// The run of a turn the line picked (job-line.ts). The person can settle, snooze or archive its
// application between the pick and the run, and it then starts nothing.
import { startRun } from "@applycalm/core/runs";
import { startWaiting, waitsInLine } from "@applycalm/core/waiting-line";
import type { AnyScope } from "./job-run.ts";
import type { Workspace } from "./workspace.ts";

/** Set on a turn the line picked (job-line.ts), which starts only while its application waits. */
export interface PickedByLine {
  readonly fromLine?: true;
}

/** Whether the person took the application of a turn the line picked out of it since. */
export const leftLine = async (
  workspace: Workspace,
  { application, fromLine }: AnyScope,
): Promise<boolean> => fromLine === true && !(await workspace(waitsInLine(application)));

/**
 * Keeps the run a turn begins with. One the line picked begins in the step that takes it out, so an
 * application the person settled or snoozed until then begins none.
 */
export const runKept = (
  workspace: Workspace,
  { application, fromLine }: AnyScope,
  harness: Parameters<typeof startRun>[1],
): Promise<number | undefined> =>
  workspace((fromLine === true ? startWaiting : startRun)(application, harness));
