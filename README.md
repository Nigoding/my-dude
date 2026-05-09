# Agent Platform MVP

This is a Claw-like in-platform chat workspace using real runtime adapters:

- Craft Agent layer: connects to Craft Agents headless server through `craft-cli`.
- PI runtime layer: connects directly to the official `@earendil-works/pi-coding-agent` SDK when `AGENT_BACKEND=pi-sdk`.
- Next.js: chat UI, API routes, streaming response.
- Postgres + Prisma: conversations, messages, agent runs, tool calls, workspace files.

## Requirements

- Node.js >= 20.6.0
- Postgres
- Craft Agents CLI if using `AGENT_BACKEND=craft-cli`
- PI model/auth configuration if using `AGENT_BACKEND=pi-sdk`

The PI SDK package requires Node.js 20+. Node 18 can install with warnings, but real PI runs are blocked by the adapter.

## Environment

Copy `.env.example` to `.env` and adjust:

```bash
DATABASE_URL="postgresql://agent:agent@localhost:5432/agent_platform?schema=public"

AGENT_BACKEND="craft-cli"

CRAFT_SERVER_URL="ws://localhost:4000"
CRAFT_SERVER_TOKEN=""
CRAFT_CLI_COMMAND="craft-cli"
CRAFT_CLI_ARGS_JSON=["run","--output-format","stream-json","{{message}}"]

PI_TOOLS="read,grep,find,ls,bash,edit,write"
```

### Craft Agent mode

Use this when you want the platform chat to drive a real Craft Agents headless server:

```bash
AGENT_BACKEND="craft-cli"
```

The adapter runs:

```bash
craft-cli run --output-format stream-json "{{message}}"
```

You can change the command without editing code:

```bash
CRAFT_CLI_COMMAND="craft-cli"
CRAFT_CLI_ARGS_JSON='["send","{{conversationId}}","{{message}}"]'
```

The placeholders available in `CRAFT_CLI_ARGS_JSON` are:

- `{{message}}`
- `{{conversationId}}`
- `{{runId}}`

### PI SDK mode

Use this to bypass Craft CLI and run the official PI SDK directly:

```bash
AGENT_BACKEND="pi-sdk"
PI_TOOLS="read,grep,find,ls,bash,edit,write"
```

PI runs inside:

```text
storage/workspaces/<conversationId>
```

## Local Start

Install dependencies:

```bash
npm install --cache .npm-cache
```

Start Postgres:

```bash
docker compose up -d
```

Run migration:

```bash
npm run db:migrate
```

Start the app:

```bash
npm run dev
```

Open:

```text
http://localhost:3000/chat
```

## Key Files

- `src/app/chat/page.tsx`: chat workspace UI.
- `src/app/api/conversations/[id]/messages/route.ts`: message API, agent run lifecycle, event persistence.
- `src/lib/agent/craft-agent.ts`: runtime dispatcher.
- `src/lib/agent/craft-cli-agent.ts`: real Craft Agents CLI adapter.
- `src/lib/agent/pi-sdk-agent.ts`: real PI SDK adapter.
- `src/lib/agent/runtime-config.ts`: backend and command configuration.
- `src/lib/agent/workspace.ts`: workspace path isolation.
- `prisma/schema.prisma`: database schema.

## Current Notes

- Tool timeline persistence now happens in the API layer, so both Craft CLI events and PI SDK events are stored as `tool_calls`.
- The Craft CLI adapter accepts JSONL-style event output, including PI-style `message_update`, `tool_execution_start`, and `tool_execution_end` events.
- If your installed Craft CLI emits a different stream schema, adjust `eventFromJsonLine()` in `src/lib/agent/craft-cli-agent.ts`.
- `npm audit` reports vulnerabilities in transitive dependencies. Do not run `npm audit fix --force` casually because it may introduce breaking upgrades.
