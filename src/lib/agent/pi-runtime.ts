import { promises as fs } from "fs";
import type { PiRuntimeInput, PiRuntimeResult } from "./types";
import { getToolDefinition } from "./tool-registry";
import { ensureWorkspace, resolveWorkspacePath } from "./workspace";

export async function executePiTool(input: PiRuntimeInput): Promise<PiRuntimeResult> {
  const tool = getToolDefinition(input.toolName);

  if (!tool || tool.risk === "deny") {
    return {
      status: "error",
      output: null,
      error: `Tool ${input.toolName} is not available.`
    };
  }

  if (tool.risk === "confirm") {
    return {
      status: "error",
      output: {
        policy: "approval_required",
        message: "MVP blocks confirm-risk tools until the approval UI is implemented."
      },
      error: "Approval required."
    };
  }

  try {
    await ensureWorkspace(input.workspaceId);

    if (input.toolName === "file.list") {
      const { resolved } = resolveWorkspacePath(input.workspaceId, ".");
      const entries = await fs.readdir(resolved, { withFileTypes: true });
      return {
        status: "success",
        output: entries.map((entry) => ({
          name: entry.name,
          type: entry.isDirectory() ? "directory" : "file"
        }))
      };
    }

    if (input.toolName === "file.read") {
      const filePath = typeof input.input.path === "string" ? input.input.path : "README.md";
      const { resolved } = resolveWorkspacePath(input.workspaceId, filePath);
      const content = await fs.readFile(resolved, "utf8");
      return {
        status: "success",
        output: {
          path: filePath,
          content
        }
      };
    }

    return {
      status: "error",
      output: null,
      error: `Tool ${input.toolName} is not implemented in the MVP runtime.`
    };
  } catch (error) {
    return {
      status: "error",
      output: null,
      error: error instanceof Error ? error.message : "Unknown PI runtime error."
    };
  }
}
