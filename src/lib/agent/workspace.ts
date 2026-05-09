import { promises as fs } from "fs";
import path from "path";

const root = process.cwd();
const workspaceRoot = path.join(root, "storage", "workspaces");

export function resolveWorkspacePath(workspaceId: string, targetPath = ".") {
  const workspacePath = path.resolve(workspaceRoot, workspaceId);
  const resolved = path.resolve(workspacePath, String(targetPath));

  if (!resolved.startsWith(workspacePath)) {
    throw new Error("Path escapes the workspace boundary.");
  }

  return { workspacePath, resolved };
}

export async function ensureWorkspace(workspaceId: string) {
  const { workspacePath } = resolveWorkspacePath(workspaceId);
  await fs.mkdir(workspacePath, { recursive: true });
  return workspacePath;
}
