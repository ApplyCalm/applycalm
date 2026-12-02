// Which turn a job's run goes on with. ApplyCalm picks it, not the agent (PROGRESS, Questions 12):
// the first turn until the job, its route and its site are settled, then the fit turn, which
// proposes a CV (ARCHITECTURE §7, step 2).
import { dueTurn, noteNoCv, recordedJob } from "@applycalm/core/fit";
import { fitTurn, jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import type { TurnScope } from "./job-run.ts";
import type { Workspace } from "./workspace.ts";

export interface NextTurns {
  readonly workspace: Workspace;
  /** The workspace's folder, where each application's job.md is kept. */
  readonly folder: string;
  /** Tells the page that the application's feed changed. */
  readonly changed: (application: number) => void;
  /** Runs one turn to its end, and answers whether it ended with its work done. */
  readonly runTurn: (scope: TurnScope) => Promise<boolean>;
  /**
   * Runs a turn ApplyCalm starts by itself, as `runTurn` does, only when no turn is at work, so it
   * never stops a turn the person started since. Answers false when it did not start.
   */
  readonly runIfIdle: (scope: TurnScope) => Promise<boolean>;
}

/**
 * The fit turn when it is due, run by `run`, or, with no CV, the note that says so. A fit turn
 * leads to no other turn, so no turn starts itself again.
 */
async function fitAfter(
  next: NextTurns,
  application: number,
  link: string,
  run: NextTurns["runTurn"],
): Promise<void> {
  const due = await next.workspace(dueTurn(application));
  if (due === "noCv") {
    await next.workspace(noteNoCv(application));
    next.changed(application);
  }
  if (due !== "fit") return;
  const job = await next.workspace(recordedJob(next.folder, application));
  await run({ application, link, turn: fitTurn(job) });
}

/** Runs a first or look-again turn, then the fit turn when that one ended well and it is due. */
export async function turnThenFit(next: NextTurns, scope: TurnScope): Promise<void> {
  if (await next.runTurn(scope))
    await fitAfter(next, scope.application, scope.link, next.runIfIdle);
}

/**
 * Runs the turn `application` is due, as Try again, the person's yes on the site card and their
 * word on a provider do. None is due while a card waits on the person.
 */
export async function goOn(next: NextTurns, application: number, link: string): Promise<void> {
  const due = await next.workspace(dueTurn(application));
  if (due === "job") await turnThenFit(next, { application, link, turn: jobTurn(link) });
  else await fitAfter(next, application, link, next.runTurn);
}
