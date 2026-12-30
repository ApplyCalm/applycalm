// The applications the app closed on, which go on by themselves after its next start (ROADMAP,
// Phase 2), and what the page shows of a turn that is due.
import type { DueTurn } from "@applycalm/core/fit";
import { type GoesOn, goesOn } from "@applycalm/core/resume";
import { goOn, type NextTurns } from "./job-next.ts";
import type { goingTurns } from "./job-going.ts";
import type { JobLine } from "./job-line.ts";
import type { ReaderManager } from "./job-readers.ts";
import type { AtReset } from "./line-runs.ts";
import type { Current, JobRunOptions } from "./job-run.ts";
import type { Workspace } from "./workspace.ts";

/**
 * Goes on with an application at the reset of its usage limit (limit-watch.ts). It joins the line
 * while another application is at work, with the yes it goes on by, and its first turn starts only
 * while `stands` says so and that yes holds.
 */
export type GoesOnAtReset = (
  one: Pick<GoesOn, "application" | "link"> & { readonly atReset: AtReset },
  stands: () => Promise<boolean>,
) => Promise<void>;

export interface Resumed {
  readonly goOnAtReset: GoesOnAtReset;
  /**
   * Goes on with the applications the app closed on (resume.ts), as many side by side as there are
   * places, while the others wait in the line before whatever is asked for meanwhile. One the
   * person moved, snoozed or went on with since is left as it is. With one tab for all they go on
   * one after another, each only while no turn is at work, and once a fill has a form in that tab
   * the rest wait for Continue.
   */
  readonly goOnAfterRestart: (going: readonly GoesOn[]) => Promise<void>;
  /** Whether the person asked anything of `application`, or a run of it started, since the start. */
  readonly touched: (application: number) => boolean;
  /** Another job or a fill already using the answer takes precedence over a delayed request. */
  readonly stillCurrent: (application: number) => Current;
}

interface Turns {
  readonly next: NextTurns;
  /** The line the other applications wait in. None with one tab for all. */
  readonly line?: Pick<JobLine, "goOnWith"> | undefined;
  readonly stillCurrent: (application: number) => Current;
}

interface Started {
  readonly options: Pick<JobRunOptions, "workspace" | "takeFailed" | "changed">;
  readonly latestRun: ReadonlyMap<number, unknown>;
  readonly going: Pick<ReturnType<typeof goingTurns>, "through">;
  /** The applications whose fill drove the tab since the start. */
  readonly control: ReadonlyMap<number, unknown>;
  readonly readers: Pick<ReaderManager, "currentApplication">;
}

/** What goes on after a start, and `kept`, which keeps a word of the person's on an application. */
export function resumed(runs: Started, { next, stillCurrent, line }: Turns) {
  const { workspace, takeFailed, changed } = runs.options;
  // The applications the person asked something of since the app started.
  const requested = new Set<number>();
  const formOfAnother = (application: number) => {
    const user = runs.readers.currentApplication();
    return user !== undefined && user !== application && runs.control.has(user);
  };
  const stillGoes = async (application: number) =>
    (await workspace(goesOn)).some((one) => one.application === application);
  const goes = async (application: number) => !formOfAnother(application) && stillGoes(application);
  const alone: NextTurns = {
    ...next,
    runTurn: (scope) => next.runIfIdle({ ...scope, stands: () => goes(scope.application) }),
  };
  const resumes: Resumed = {
    goOnAtReset: ({ application, link, atReset }, stands) => {
      const turns: NextTurns = {
        ...next,
        asks: { limit: atReset.afterRun },
        runTurn: (scope) => next.runIfIdle({ ...scope, stands, atReset }),
      };
      return runs.going.through(application, () => goOn(turns, application, link));
    },
    goOnAfterRestart: async (going) => {
      if (line !== undefined)
        return line.goOnWith(
          going.map(({ application }) => application),
          stillGoes,
        );
      for (const { application, link } of going)
        if (await goes(application))
          await runs.going
            .through(application, () => goOn(alone, application, link))
            .catch(takeFailed);
    },
    touched: (application) => requested.has(application) || runs.latestRun.has(application),
    stillCurrent: (application) => {
      requested.add(application);
      return stillCurrent(application);
    },
  };
  const kept = async (application: number, change: Parameters<Workspace>[0]) => {
    requested.add(application);
    await workspace(change);
    changed(application);
  };
  return { ...resumes, kept };
}

interface StoredDue {
  readonly due: DueTurn;
  readonly left: boolean;
}

/**
 * What the page shows of the turn `due`, given the application's `place` in the line. One left over
 * counts only until something is asked, or again once it left the line with no turn.
 */
export const dueShown = ({ due, left }: StoredDue, touched: boolean, place?: "waits" | "out") => ({
  fillDue: due === "fill",
  turnDue: due !== "none",
  leftOver: left && (place === "out" || !touched),
  ...(place === "waits" ? { waitsInLine: true as const, leftOver: false } : {}),
});
