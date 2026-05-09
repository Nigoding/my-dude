export type AgentBackend = "craft-cli" | "pi-sdk";

export function getAgentBackend(): AgentBackend {
  const backend = process.env.AGENT_BACKEND ?? process.env.CRAFT_AGENT_MODE ?? "craft-cli";

  if (backend === "pi-sdk") return "pi-sdk";
  return "craft-cli";
}

export function getEnvList(name: string, fallback: string[]) {
  const value = process.env[name];
  if (!value) return fallback;

  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) {
      return parsed;
    }
  } catch {
    // Fall through to whitespace parsing.
  }

  return value.split(/\s+/).filter(Boolean);
}

export function interpolateArgs(args: string[], values: Record<string, string>) {
  return args.map((arg) =>
    Object.entries(values).reduce(
      (current, [key, value]) => current.replaceAll(`{{${key}}}`, value),
      arg
    )
  );
}
