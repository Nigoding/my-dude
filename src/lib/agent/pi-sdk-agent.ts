import type { AgentContext, AgentEvent } from "./types";
import { ensureWorkspace } from "./workspace";

type PiSdkModule = typeof import("@earendil-works/pi-coding-agent");

function latestUserMessage(context: AgentContext) {
  return [...context.messages].reverse().find((message) => message.role === "user");
}

function buildPiPrompt(context: AgentContext) {
  const latest = latestUserMessage(context)?.content ?? "";
  const recent = context.messages
    .slice(-10)
    .map((message) => `${message.role}: ${message.content}`)
    .join("\n\n");

  return `You are the PI execution runtime inside an in-platform Claw-like workspace.

Use tools only inside the current workspace. Explain what you did clearly.

Recent conversation:
${recent}

User request:
${latest}`;
}

export async function* runPiSdkAgent(context: AgentContext): AsyncGenerator<AgentEvent> {
  yield { type: "run_started", runId: context.runId };

  if (Number(process.versions.node.split(".")[0]) < 20) {
    throw new Error(
      "PI SDK requires Node.js >= 20.6.0. Current runtime is " + process.version
    );
  }

  const pi = (await import("@earendil-works/pi-coding-agent")) as PiSdkModule;
  const cwd = await ensureWorkspace(context.conversationId);
  const tools = (process.env.PI_TOOLS ?? "read,grep,find,ls,bash,edit,write")
    .split(",")
    .map((tool) => tool.trim())
    .filter(Boolean);

  const { session } = await pi.createAgentSession({
    cwd,
    tools,
    sessionManager: pi.SessionManager.inMemory(cwd)
  });

  const pending: AgentEvent[] = [];
  let done = false;
  let finalContent = "";
  let rejectWith: Error | undefined;

  const unsubscribe = session.subscribe((event) => {
    if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
      const text = event.assistantMessageEvent.delta;
      finalContent += text;
      pending.push({ type: "text_delta", text });
    }

    if (event.type === "tool_execution_start") {
      pending.push({
        type: "tool_started",
        toolCallId: event.toolCallId,
        toolName: event.toolName,
        input: event.args
      });
    }

    if (event.type === "tool_execution_end") {
      pending.push({
        type: "tool_completed",
        toolCallId: event.toolCallId,
        toolName: event.toolName,
        status: event.isError ? "failed" : "completed",
        output: event.result
      });
    }

    if (event.type === "agent_end") {
      done = true;
    }
  });

  const promptPromise = session.prompt(buildPiPrompt(context)).catch((error: unknown) => {
    rejectWith = error instanceof Error ? error : new Error("PI SDK prompt failed.");
    done = true;
  });

  while (!done || pending.length > 0) {
    const event = pending.shift();

    if (event) {
      yield event;
      continue;
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  unsubscribe();
  await promptPromise;

  if (rejectWith) {
    throw rejectWith;
  }

  yield { type: "run_completed", content: finalContent.trim() };
}
