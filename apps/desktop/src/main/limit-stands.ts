// Whether the person's yes to go on at a reset still holds, asked until the turn really starts: it
// is for the agent and the account of the run that ended at the limit, and for no other
// (T3_FEATURES §2). A changed default or a new sign-in would send their data to someone else.
import type { Waiting } from "@applycalm/core/waiting-line";
import { lapseYes } from "@applycalm/core/limit-yes";
import type { AgentUsed } from "@applycalm/core/run-events";
import { sameLimit } from "../shared/limits.ts";
import { personHasTab } from "./held-tabs.ts";
import type { NextTurns } from "./job-next.ts";
import type { JobRunOptions } from "./job-run.ts";
import type { Runs } from "./job-tools.ts";
import type { AtReset } from "./line-runs.ts";
import { leavesTab, ownTab, type TabNow } from "./phone-retry.ts";
import { type RunAgent, shownAgent } from "./run-agent.ts";
import { type StoredJob, storedJob } from "./stored-job.ts";

/** Whether the phone whose yes a wait is by is still allowed, by the run that ended at the limit. */
export type YesPhones = Map<number, () => boolean>;

/** Whether the person allows no more the phone that said yes after `afterRun`. */
export const phoneGone = (phones: YesPhones | undefined, afterRun: number): boolean =>
  phones?.get(afterRun)?.() === false;

/** The agent the last run of `job` ran with. */
export const lastAgent = (job: Pick<StoredJob, "runs">): AgentUsed | undefined =>
  job.runs.at(-1)?.events.find((event) => event.kind === "agentUsed");

// A search goes to the model the person saw as they started it, and a Codex search names none.
const searchModel = ({ openCode, cli, model }: Pick<AgentUsed, "openCode" | "cli" | "model">) =>
  openCode || cli ? model : null;

/** Whether `job` is due a turn that `agent` spends the same account's limit on as its last run. */
export function goesOnAlike(job: StoredJob, agent: RunAgent): boolean {
  if (job.due === "none" || job.due === "noCv") return false;
  const used = lastAgent(job);
  if (used === undefined || agent.removed) return false;
  const now = shownAgent(agent);
  return sameLimit(used, now) && (job.due !== "search" || searchModel(used) === searchModel(now));
}

/** Whether `agent` is still the one of the last run of `job`, on the same sign-in. */
export async function agentStands(
  { signedInSince }: Pick<JobRunOptions, "signedInSince">,
  job: StoredJob,
  agent: RunAgent,
): Promise<boolean> {
  const last = job.runs.at(-1);
  if (last === undefined || !goesOnAlike(job, agent)) return false;
  return (await signedInSince?.(agent, last.endedAt ?? last.startedAt)) !== true;
}

/** What the turn of the yes that followed `afterRun` asks right before its run is kept. */
export const atResetOf = (
  asks: Pick<JobRunOptions, "workspace" | "signedInSince" | "yesPhones"> & {
    readonly tab: () => TabNow;
  },
  application: number,
  afterRun: number,
): AtReset => ({
  afterRun,
  holds: async (agent) =>
    (await agentStands(asks, await asks.workspace(storedJob(application)), agent)) &&
    (await leavesTab(asks.workspace, application, asks.tab).stands()) &&
    // Asked last, as the person can remove the phone while the others are read.
    !phoneGone(asks.yesPhones, afterRun),
});

/**
 * Starts the turns of an entry of the line with `start`. One there by a yes for a reset starts only
 * while the yes holds. Otherwise it leaves the line, and its page offers Continue.
 */
export async function whileYesHolds(
  runs: Runs,
  { application, limit }: Waiting,
  next: NextTurns,
  start: (next: NextTurns) => Promise<void>,
): Promise<void> {
  if (limit === undefined) return start(next);
  const { workspace, heldForms, changed } = runs.options;
  const tab = () => ownTab(application, heldForms, (id) => personHasTab(runs, id));
  const atReset = atResetOf({ ...runs.options, tab }, application, limit);
  try {
    await start({ ...next, runTurn: (scope) => next.runTurn({ ...scope, atReset }) });
  } finally {
    // A run took the yes with it. One that never began leaves it, and nothing would end it.
    if (!runs.quitting.now && (await workspace(lapseYes(application, limit)))) changed(application);
  }
}
