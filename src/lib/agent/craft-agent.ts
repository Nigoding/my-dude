import { runCraftCliAgent } from "./craft-cli-agent";
import { runPiSdkAgent } from "./pi-sdk-agent";
import { getAgentBackend } from "./runtime-config";
import type { AgentContext, AgentEvent } from "./types";

const encoder = new TextEncoder();

export async function* runCraftAgent(context: AgentContext): AsyncGenerator<AgentEvent> {
  const backend = getAgentBackend();
  const runner = backend === "pi-sdk" ? runPiSdkAgent : runCraftCliAgent;

  for await (const event of runner(context)) {
    yield event;
  }
}

export function encodeEvent(event: AgentEvent) {
  return encoder.encode(`${JSON.stringify(event)}\n`);
}
