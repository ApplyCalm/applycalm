/** The phone's clock. The tests bring their own, so none of them waits for time to pass. */
export interface Clock {
  /** Runs `run` once `ms` are over, unless the function it gives back is called first. */
  readonly after: (ms: number, run: () => void) => () => void;
  /** Milliseconds from a start of its own. It runs on evenly when the phone's time is set anew. */
  readonly steady: () => number;
}
