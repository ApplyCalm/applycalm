// The two agents of "Tailor with two models", as the dialog's pickers change them.
import type { Agent } from "../../shared/job.ts";
import { sourceOf } from "./pending-picks.ts";

const NO_PARTS = { account: null, model: null, effort: null, serviceTier: null };

const isTool = ({ pi, openCode, cli }: Partial<Agent>): boolean =>
  pi === true || openCode === true || cli !== undefined;

/** `agent` with the part the person picked. Only Codex keeps the parts the pick leaves out. */
export const withPick = (agent: Agent, change: Partial<Agent>): Agent =>
  isTool(agent) || isTool(change) ? { ...NO_PARTS, ...change } : { ...agent, ...change };

/** Whether both would do the same work, so there is nothing to compare. */
export const alike = (one: Agent, two: Agent): boolean =>
  sourceOf(one) === sourceOf(two) &&
  one.model === two.model &&
  one.effort === two.effort &&
  one.serviceTier === two.serviceTier;
