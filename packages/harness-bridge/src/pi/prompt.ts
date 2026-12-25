import { writeFileSync } from "node:fs";
import { join } from "node:path";

// Pi otherwise appends the run folder, which can contain the person's account name.
interface Pi {
  getActiveTools: () => readonly string[];
  on(
    name: "before_agent_start",
    handler: (event: { systemPrompt: string }) => { systemPrompt: string },
  ): void;
  on(name: "before_provider_request", handler: () => void): void;
}

const isOurs = (tool: string) => /^mcp__applycalm__ac_[a-z0-9_]+$/u.test(tool);

export default function prompt(pi: Pi) {
  const systemPrompt = process.env["APPLYCALM_INSTRUCTIONS"];
  const dir = process.env["PI_CODING_AGENT_DIR"];
  if (!systemPrompt || !dir) throw new Error("Missing instructions");
  // A prompt the person's own arguments name stays, with ApplyCalm's after it.
  const beside = process.env["APPLYCALM_OWN_PROMPT"] === "1";
  pi.on("before_agent_start", (event) => ({
    systemPrompt: beside ? `${event.systemPrompt}\n\n${systemPrompt}` : systemPrompt,
  }));
  // What the person typed can give Pi more tools than ApplyCalm's, which it needs all the same.
  const more = process.env["APPLYCALM_MORE_TOOLS"] === "1";
  // Pi waits for direct MCP tools during before_agent_start. Check after all those handlers.
  pi.on("before_provider_request", () => {
    const tools = pi.getActiveTools();
    // Pi continues after a thrown extension error. End this private child before it sends the task.
    if (!tools.some(isOurs) || (!more && !tools.every(isOurs))) process.exit(1);
  });
  writeFileSync(join(dir, "ready"), "", { mode: 0o600 });
}
