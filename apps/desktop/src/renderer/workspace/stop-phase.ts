// What a pressed Stop shows, after T3 Code's useStopPhase (ComposerPrimaryActions.tsx): pending
// until the run ends, and free for another press after 10 seconds without an end.

export type StopPhase = "pending" | "timedOut";

export interface StopState {
  readonly run: string | undefined;
  readonly phase: StopPhase | undefined;
}

export const START: StopState = { run: undefined, phase: undefined };

/** How long a pressed Stop stays off while its run has not ended. */
export const PENDING_MS = 10_000;

/**
 * The state once the page has looked at a run. A phase belongs to one run of one application, so
 * another run starts with none, and a run that has ended holds none.
 */
export function seen(state: StopState, run: string | undefined, working: boolean): StopState {
  if (run !== state.run) return { run, phase: undefined };
  return working || state.phase === undefined ? state : { run, phase: undefined };
}

/** The state after a press on Stop, which counts only while the run works. */
export function pressed(state: StopState, working: boolean): StopState {
  return working ? { run: state.run, phase: "pending" } : state;
}

/** The state once a pending Stop has waited its time. A wait whose phase has gone changes nothing. */
/** The stop asked of `run` failed, so its button takes a press again at once. */
export function failed(state: StopState, run: string | undefined): StopState {
  return state.run === run && state.phase === "pending" ? { run, phase: undefined } : state;
}

export function waited(state: StopState): StopState {
  return state.phase === "pending" ? { run: state.run, phase: "timedOut" } : state;
}
