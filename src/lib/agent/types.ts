import type { MessageRole, ToolCallStatus } from "@prisma/client";

export type ChatMessage = {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: Date;
};

export type ToolDefinition = {
  name: string;
  description: string;
  risk: "safe" | "confirm" | "deny";
};

export type ToolInput = Record<string, unknown>;

export type PiRuntimeInput = {
  runId: string;
  toolName: string;
  input: ToolInput;
  workspaceId: string;
};

export type PiRuntimeResult = {
  status: "success" | "error";
  output: unknown;
  logs?: string[];
  error?: string;
};

export type AgentContext = {
  userId: string;
  conversationId: string;
  runId: string;
  messages: ChatMessage[];
  tools: ToolDefinition[];
};

export type AgentEvent =
  | { type: "run_started"; runId: string }
  | { type: "text_delta"; text: string }
  | { type: "tool_started"; toolCallId: string; toolName: string; input: unknown }
  | {
      type: "tool_completed";
      toolCallId: string;
      toolName: string;
      status: ToolCallStatus;
      output: unknown;
    }
  | { type: "run_completed"; content: string }
  | { type: "run_failed"; error: string };
