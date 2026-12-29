// Steps that must not overlap, such as a turn's start and a move out of work, or two saves that
// each write a file from what the database holds.

/** A queue that runs each step once every step queued before it has ended. */
export interface OneAtATime {
  /** Runs `step` after every step queued before it, and answers as it answers. */
  readonly inTurn: <T>(step: () => Promise<T>) => Promise<T>;
  /** Ends once every step queued so far has ended. */
  readonly idle: () => Promise<unknown>;
}

export function oneAtATime(): OneAtATime {
  let last: Promise<unknown> = Promise.resolve();
  return {
    inTurn: (step) => {
      const done = last.then(step);
      // A step that fails fails its own caller, and the next step still runs.
      last = Promise.allSettled([done]);
      return done;
    },
    idle: () => last,
  };
}

// Drawing a page takes a hidden window or two, and its address serves one PDF at a time.
export const pageDrawings = oneAtATime();

// An export copies the database, then the CVs' own files. One changed or removed in between would be
// missing from the copy, and one removed just before would stay in it. So each such change is one
// step with its row, and so are these two copies.
export const cvFileSteps = oneAtATime();

// The same of an application's files, which an export copies last. A step here may take one of the
// CVs' files, and never the other way round.
export const jobFileSteps = oneAtATime();

// A slow document read must finish before handing a later email body to the same clipboard.
export const jobCopies = oneAtATime();
