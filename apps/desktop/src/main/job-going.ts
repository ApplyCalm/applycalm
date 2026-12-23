// Which applications go on with a due turn, from the request until that turn is over. The turn itself
// is at work only once the one before it stopped and its tools started, which can take seconds.

import type { JobRunOptions, JobRuns } from "./job-run.ts";
import { refresh } from "./job-tools.ts";

export interface Going {
  /** Whether `goOn` or `goOnUnlessAtWork` of `application` is not over, its turn at work or not. */
  readonly goingOn: (application: number) => boolean;
}

/** Counts each application's requests that are not over yet. `changed` tells the page of each. */
export function goingTurns(changed: (application: number) => void) {
  const going = new Map<number, number>();
  const goingOn = (application: number) => (going.get(application) ?? 0) > 0;
  const count = (application: number, by: 1 | -1) => {
    going.set(application, (going.get(application) ?? 0) + by);
    if (!goingOn(application)) going.delete(application);
    changed(application);
  };
  const through = async (application: number, turn: () => Promise<void>) => {
    count(application, 1);
    try {
      await turn();
    } finally {
      count(application, -1);
    }
  };
  return { goingOn, through };
}

/** `runs`, which also tells the applications whose `goOn` or `goOnUnlessAtWork` is not over. */
export function withGoing(options: JobRunOptions, runs: Omit<JobRuns, keyof Going>): JobRuns {
  const { goingOn, through } = goingTurns((application) => refresh(options, application));
  return {
    ...runs,
    goingOn,
    goOn: (application, ...rest) => through(application, () => runs.goOn(application, ...rest)),
    goOnUnlessAtWork: (application, ...rest) =>
      through(application, () => runs.goOnUnlessAtWork(application, ...rest)),
  };
}
