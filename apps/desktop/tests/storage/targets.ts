// The agent menu of a computer with the person's own Codex alone, whose models no test reads.
import { recipientOf } from "../../src/main/helper-targets.ts";
import type { JobRunOptions } from "../../src/main/job-run.ts";

export const ownCodexOnly: JobRunOptions["targets"] = {
  settings: () => ({ language: "en", appearance: "light" }),
  cliFound: () => [],
  models: async () => [],
  recipient: async (agent) => ({ to: recipientOf(agent) }),
};
