import type { ToolDefinition } from "./types";

export const toolDefinitions: ToolDefinition[] = [
  {
    name: "file.list",
    description: "List files in the current conversation workspace.",
    risk: "safe"
  },
  {
    name: "file.read",
    description: "Read a file from the current conversation workspace.",
    risk: "safe"
  },
  {
    name: "file.write",
    description: "Write a generated file into the workspace.",
    risk: "confirm"
  },
  {
    name: "shell.run",
    description: "Run a shell command inside the sandbox.",
    risk: "confirm"
  }
];

export function getToolDefinition(name: string) {
  return toolDefinitions.find((tool) => tool.name === name);
}
