import { writeFileSync } from "node:fs";
import { join } from "node:path";

// Pi otherwise appends the run folder, which can contain the person's account name.
interface Pi {
  getActiveTools: () => readonly string[];
  on(name: "before_agent_start", handler: () => { systemPrompt: string }): void;
  on(name: "before_provider_request", handler: () => void): void;
}

export default function prompt(pi: Pi) {
  const systemPrompt = process.env["APPLYCALM_INSTRUCTIONS"];
  const dir = process.env["PI_CODING_AGENT_DIR"];
  if (!systemPrompt || !dir) throw new Error("Missing instructions");
  pi.on("before_agent_start", () => ({ systemPrompt }));
  // Pi waits for direct MCP tools during before_agent_start. Check after all those handlers.
  pi.on("before_provider_request", () => {
    const tools = pi.getActiveTools();
    // Pi continues after a thrown extension error. End this private child before it sends the task.
    if (!tools.length || tools.some((tool) => !/^mcp__applycalm__ac_[a-z0-9_]+$/u.test(tool)))
      process.exit(1);
  });
  writeFileSync(join(dir, "ready"), "", { mode: 0o600 });
}
