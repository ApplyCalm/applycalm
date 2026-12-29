// Which applications go on with a due turn, from the request until that turn is over. The turn itself
// is at work only once the one before it stopped and its tools started, which can take seconds.
import { noteUnanswered } from "./job-next.ts";
import type { Current, JobRuns } from "./job-run.ts";
import type { Runs } from "./job-tools.ts";
import { cleanup, type Step } from "./turn-ends.ts";
import { untilOver } from "./under-way.ts";

export interface Going {
  /** Whether `goOn` or `goOnUnlessAtWork` of `application` is not over, at work or in the line. */
  readonly goingOn: (application: number) => boolean;
  /**
   * Runs the turn the application is due, as `goOn` does, unless a turn of it is at work as the
   * turn would start: two messages or answers sent at once start one turn, and the next reads both.
   * The link may still be read, as the request goes on from here. Undefined starts nothing.
   */
  readonly goOnUnlessAtWork: (
    application: number,
    link: string | null | Promise<string | null | undefined>,
    current?: Current,
  ) => Promise<void>;
}

/** The runs before `withGoing`, whose `goOnUnlessAtWork` takes a link already read. */
type Started = Omit<JobRuns, keyof Going> & {
  readonly goOnUnlessAtWork: (
    application: number,
    link: string | null,
    current: Current,
  ) => Promise<void>;
};

/** A count for each application, which starts at none. */
function counts() {
  const kept = new Map<number, number>();
  const of = (application: number) => kept.get(application) ?? 0;
  return {
    of,
    /** Adds `by`, and answers with what the count comes to. */
    add: (application: number, by: 1 | -1) => {
      const now = of(application) + by;
      if (now === 0) kept.delete(application);
      else kept.set(application, now);
      return now;
    },
  };
}

/** Counts each application's requests that are not over yet. `changed` tells the page of each. */
export function goingTurns(changed: (application: number) => void) {
  // What a request leaves to do still counts as going on, but not as a turn.
  const [going, turns] = [counts(), counts()];
  const count = (application: number, by: 1 | -1) => {
    going.add(application, by);
    changed(application);
  };
  /** Runs `turn`, then `left` when it was the last request, also after a turn that failed. */
  const through = async (application: number, turn: () => Promise<void>, left?: Step) => {
    let last = false;
    const own = async () => {
      turns.add(application, 1);
      try {
        await turn();
      } finally {
        // Told as the turn ends, so of two that end together only the later one is the last.
        last = turns.add(application, -1) === 0;
      }
    };
    count(application, 1);
    try {
      // A request that came since does what is left after its own turn.
      await cleanup([own, () => (last && turns.of(application) === 0 ? left?.() : undefined)]);
    } finally {
      count(application, -1);
    }
  };
  return { goingOn: (application: number) => going.of(application) > 0, through };
}

/**
 * Runs a request for the turn an application is due, and notes comments of the person's that no turn
 * took up. A quit notes nothing, as the next start offers Continue for a turn that never started
 * (resume.ts). Nor does one that waits in the line, as its turn is still to come.
 */
export const noting =
  (
    {
      options,
      going: { through },
      quitting,
    }: Pick<Runs, "going" | "quitting"> & {
      readonly options: Pick<Runs["options"], "workspace" | "underWay">;
    },
    runs: Pick<JobRuns, "stillCurrent" | "working"> & {
      readonly waits: (application: number) => boolean;
    },
  ) =>
  (application: number, turn: () => Promise<void>) => {
    const sameJob = runs.stillCurrent(application);
    const left = async () => {
      if (quitting.now || runs.working(application) || runs.waits(application)) return;
      await options.workspace(noteUnanswered(application, !sameJob()));
    };
    return untilOver(options.underWay, through(application, turn, left));
  };

/**
 * `runs`, which also tells the applications whose `goOn` or `goOnUnlessAtWork` is not over. One
 * that started no turn on the person's comments, or whose turn failed as it started, notes it.
 */
export function withGoing(
  shared: Pick<Runs, "options" | "going" | "quitting">,
  runs: Started,
): JobRuns {
  const waits = (application: number) => runs.line?.waits(application) === true;
  const noted = noting(shared, { ...runs, waits });
  return {
    ...runs,
    goingOn: (application) => shared.going.goingOn(application) || waits(application),
    goOn: (application, ...rest) => noted(application, () => runs.goOn(application, ...rest)),
    goOnUnlessAtWork: (application, link, current = runs.stillCurrent(application)) =>
      noted(application, async () => {
        const found = await link;
        if (found !== undefined) await runs.goOnUnlessAtWork(application, found, current);
      }),
  };
}
