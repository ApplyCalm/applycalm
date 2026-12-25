// Settings' Outside agents in each state, and the job one of them suggests, on made-up data.
import type { OutsideAgentsView, OutsideJob } from "../../../shared/outside-agents.ts";

const ON: OutsideAgentsView = {
  state: "on",
  address: "http://127.0.0.1:24817/mcp",
  key: `${"Maya".repeat(10)}May`,
};

/** By the address after "settings/outside/". */
const VIEWS: Readonly<Record<string, OutsideAgentsView>> = {
  off: { state: "off" },
  "off-not-saved": { state: "offNotSaved" },
  "port-taken": { state: "portTaken" },
  "not-started": { state: "failed" },
  "revoke-not-saved": { state: "revokeNotSaved", chosen: true },
};

export const outsideView = (state: string | undefined, first: boolean): OutsideAgentsView =>
  first ? { state: "off" } : ((state === undefined ? undefined : VIEWS[state]) ?? ON);

export const OUTSIDE_JOB: OutsideJob = {
  card: 1,
  company: "Harbor Grid",
  role: "Product Designer",
  link: "https://harbor-grid.example/jobs/7",
};
