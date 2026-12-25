// The turns whose agent has no task yet. The task of a turn after the site question holds the
// person's profile, so it doesn't go once they take the site back while the agent's program starts.
import { takesPictures } from "@applycalm/core/attachments";
import { helperActs } from "./helper-runs.ts";
import type { PersonActs } from "./job-approvals.ts";
import { stopTurn } from "./job-cleanup.ts";
import type { Made, Runs } from "./job-tools.ts";
import { cleanup } from "./turn-ends.ts";

/** Whether the site was confirmed as a turn became due, so it starts no agent once that is gone. */
export interface DueOnSite {
  readonly onSite?: boolean;
}

/** A turn whose agent has no task yet, and whether the person took its site back meanwhile. */
export interface Untold {
  takenBack: boolean;
}

/**
 * Keeps that the turn of `application`, due while its site was confirmed, has no task yet. With the
 * site gone by now, the person took it back as the turn was made.
 */
export async function startsUntold(
  runs: Pick<Runs, "untold" | "options">,
  application: number,
  made: Made,
): Promise<void> {
  // Kept before the read, so a site taken back meanwhile finds the turn.
  const untold: Untold = { takenBack: false };
  made.untold = untold;
  runs.untold.set(application, untold);
  if (!(await runs.options.workspace(takesPictures(application)))) untold.takenBack = true;
}

/** The turn's agent never gets its task, or has it. */
function leavesUntold(runs: Pick<Runs, "untold">, application: number, { untold }: Made): void {
  if (untold !== undefined && runs.untold.get(application) === untold)
    runs.untold.delete(application);
}

/**
 * A turn whose harness never hands its agent the task leaves the tab to the application that had
 * it, so a form, a download or a new tab there is that application's again (§4.4). A form on the
 * turn's own line on that tab, held now or held while it was lent, keeps the tab. Its start is
 * over either way, so a form in a tab another application's page opened may go.
 */
export function leaveTab(runs: Runs, application: number, made: Made): void {
  leavesUntold(runs, application, made);
  runs.readers.startEnded(application, false);
  if (!made.onTab || made.took === true || made.owner?.heldOnTab === true) return;
  if (runs.options.heldForms(application, made.page?.id).size === 0)
    runs.readers.giveBack(application);
}

/** The turn's harness hands its agent the task. */
export function hears(runs: Pick<Runs, "untold">, application: number, made: Made): void {
  made.heard = true;
  leavesUntold(runs, application, made);
}

/**
 * The person took a site back: what an agent asks for there gets no answer any more, and a turn
 * whose agent has no task yet ends.
 */
async function siteTakenBack(runs: Runs): Promise<void> {
  const ends = async ([application, turn]: readonly [number, Untold]) => {
    if (await runs.options.workspace(takesPictures(application))) return;
    if (runs.untold.get(application) !== turn) return;
    // One still making its tools has nothing to stop yet, and starts no agent once it reads this.
    turn.takenBack = true;
    await stopTurn(runs, application, "siteTakenBack");
  };
  // All at once, as an agent can get its task while another turn takes seconds to end.
  const begun = [...[...runs.untold].map(ends), runs.approvals.siteTakenBack()];
  await Promise.allSettled(begun);
  await cleanup(begun.map((each) => () => each));
}

/** What the person answers, asks a helper and takes back while turns work. */
export const personActs = (runs: Runs): PersonActs => ({
  ...helperActs(runs),
  ...runs.approvals,
  siteTakenBack: () => siteTakenBack(runs),
});
