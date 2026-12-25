// The run of a turn the line picked (job-line.ts). The person can settle, snooze or archive its
// application between the pick and the run, and it then starts nothing.
import { startUnlessHeld } from "@applycalm/core/delivery";
import { startAtReset } from "@applycalm/core/limit-yes";
import { startRun } from "@applycalm/core/runs";
import { startWaiting, waitsInLine } from "@applycalm/core/waiting-line";
import type { AnyScope } from "./job-run.ts";
import type { Made, Runs } from "./job-tools.ts";
import { harnessOf, type RunAgent } from "./run-agent.ts";
import { leavesUntold, startsByYes } from "./untold-turns.ts";
import type { Workspace } from "./workspace.ts";

/** The person's yes a turn goes on by, once the limit that the run `afterRun` ended at reset. */
export interface AtReset {
  readonly afterRun: number;
  /** Whether the yes is for `agent`, the one the turn is about to run with. */
  readonly holds: (agent: RunAgent) => Promise<boolean>;
}

/** Set on a turn the line picked (job-line.ts), which starts only while its application waits. */
export interface PickedByLine {
  readonly fromLine?: true;
  readonly atReset?: AtReset;
}

/** Whether the person took the application of a turn the line picked out of it since. */
export const leftLine = async (
  workspace: Workspace,
  { application, fromLine }: AnyScope,
): Promise<boolean> => fromLine === true && !(await workspace(waitsInLine(application)));

/** Whether the turn of `scope` fills the form, or writes the pack or the email. */
export const delivers = (scope: AnyScope): boolean =>
  "fillSite" in scope || "missingOutput" in scope;

/**
 * Keeps the run a turn begins with. One the line picked begins in the step that takes it out, so an
 * application the person settled or snoozed until then begins none. One that goes on at a reset
 * begins in the step that takes the person's yes, so their call-off or the turn wins, never both.
 * One that delivers begins only while no other application for the job was sent.
 */
export async function runKept(
  runs: Runs,
  scope: AnyScope,
  made: Made,
  agent: RunAgent,
): Promise<number | undefined> {
  const { application, fromLine, atReset } = scope;
  const { workspace, changed } = runs.options;
  const harness = harnessOf(agent);
  const keeps = async (start: ReturnType<typeof startWaiting>) => {
    if (!delivers(scope)) return workspace(start);
    const kept = await workspace(startUnlessHeld(application, start));
    if (kept === undefined) changed(application);
    return kept;
  };
  if (atReset === undefined)
    return keeps((fromLine === true ? startWaiting : startRun)(application, harness));
  // Kept before the yes is taken, so a sign-in meanwhile ends the yes or this turn.
  startsByYes(runs, application, made, agent);
  let run: number | undefined;
  try {
    if (await atReset.holds(agent))
      run = await keeps(startAtReset(application, atReset.afterRun, harness));
    return run;
  } finally {
    if (run === undefined) leavesUntold(runs, application, made);
  }
}
