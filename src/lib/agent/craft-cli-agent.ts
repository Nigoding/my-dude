import { spawn } from "child_process";
import { randomUUID } from "crypto";
import { AsyncEventQueue } from "./async-event-queue";
import type { AgentContext, AgentEvent } from "./types";
import { getEnvList, interpolateArgs } from "./runtime-config";

function latestUserMessage(context: AgentContext) {
  return [...context.messages].reverse().find((message) => message.role === "user");
}

function buildConversationPrompt(context: AgentContext) {
  const latest = latestUserMessage(context)?.content ?? "";
  const recent = context.messages
    .slice(-10)
    .map((message) => `${message.role}: ${message.content}`)
    .join("\n\n");

  return `You are the Craft Agent for this product's in-platform chat workspace.

Conversation id: ${context.conversationId}
Run id: ${context.runId}

Recent conversation:
${recent}

Current user request:
${latest}`;
}

function eventFromJsonLine(line: string): AgentEvent[] | null {
  try {
    const event = JSON.parse(line) as Record<string, unknown>;
    const type = String(event.type ?? "");

    if (type === "text_delta" && typeof event.text === "string") {
      return [{ type: "text_delta", text: event.text }];
    }

    if (
      type === "message_update" &&
      typeof event.assistantMessageEvent === "object" &&
      event.assistantMessageEvent !== null
    ) {
      const update = event.assistantMessageEvent as Record<string, unknown>;
      if (update.type === "text_delta" && typeof update.delta === "string") {
        return [{ type: "text_delta", text: update.delta }];
      }
    }

    if (
      (type === "tool_call" || type === "tool_execution_start") &&
      typeof event.toolName === "string"
    ) {
      return [
        {
          type: "tool_started",
          toolCallId: String(event.toolCallId ?? randomUUID()),
          toolName: event.toolName,
          input: event.args ?? event.input ?? {}
        }
      ];
    }

    if (
      (type === "tool_result" || type === "tool_execution_end") &&
      typeof event.toolName === "string"
    ) {
      return [
        {
          type: "tool_completed",
          toolCallId: String(event.toolCallId ?? randomUUID()),
          toolName: event.toolName,
          status: event.isError ? "failed" : "completed",
          output: event.result ?? event.output ?? null
        }
      ];
    }

    if (typeof event.text === "string") {
      return [{ type: "text_delta", text: event.text }];
    }

    return null;
  } catch {
    return null;
  }
}

export async function* runCraftCliAgent(context: AgentContext): AsyncGenerator<AgentEvent> {
  yield { type: "run_started", runId: context.runId };

  const prompt = buildConversationPrompt(context);
  const command = process.env.CRAFT_CLI_COMMAND ?? "craft-cli";
  const args = interpolateArgs(
    getEnvList("CRAFT_CLI_ARGS_JSON", ["run", "--output-format", "stream-json", "{{message}}"]),
    {
      message: prompt,
      conversationId: context.conversationId,
      runId: context.runId
    }
  );

  const child = spawn(command, args, {
    cwd: process.cwd(),
    env: {
      ...process.env,
      CRAFT_SERVER_URL: process.env.CRAFT_SERVER_URL ?? "ws://localhost:4000",
      CRAFT_SERVER_TOKEN: process.env.CRAFT_SERVER_TOKEN ?? ""
    },
    windowsHide: true
  });

  let finalContent = "";
  let stdoutBuffer = "";
  let stderr = "";

  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");

  const queue = new AsyncEventQueue<AgentEvent>();

  child.stdout.on("data", (chunk: string) => {
    stdoutBuffer += chunk;
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.trim()) continue;
      const events = eventFromJsonLine(line);

      if (events) {
        for (const event of events) queue.push(event);
      } else {
        queue.push({ type: "text_delta", text: `${line}\n` });
      }
    }
  });

  child.stderr.on("data", (chunk: string) => {
    stderr += chunk;
  });

  const exitPromise = new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  }).catch((error: unknown) => {
    throw new Error(
      `Failed to start Craft CLI command "${command}". Install Craft Agents CLI or set CRAFT_CLI_COMMAND. ${
        error instanceof Error ? error.message : ""
      }`
    );
  });

  void exitPromise
    .then((exitCode) => {
      if (stdoutBuffer.trim()) {
        const events = eventFromJsonLine(stdoutBuffer);
        if (events) {
          for (const event of events) queue.push(event);
        } else {
          queue.push({ type: "text_delta", text: stdoutBuffer });
        }
      }

      if (exitCode !== 0) {
        queue.push({
          type: "run_failed",
          error: stderr.trim() || `Craft CLI exited with code ${exitCode}.`
        });
      }

      queue.close();
    })
    .catch((error: unknown) => {
      queue.push({
        type: "run_failed",
        error: error instanceof Error ? error.message : "Craft CLI failed."
      });
      queue.close();
    });

  for await (const event of queue) {
    if (event.type === "text_delta") {
      finalContent += event.text;
    }

    yield event;

    if (event.type === "run_failed") {
      return;
    }
  }

  yield { type: "run_completed", content: finalContent.trim() };
}
