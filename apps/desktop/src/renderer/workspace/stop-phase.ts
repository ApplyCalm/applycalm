// What a pressed Stop shows, after T3 Code's useStopPhase (ComposerPrimaryActions.tsx): pending
// until the run ends, free for another press after 10 seconds without an end, and landed for a
// moment once a clicked one's run has ended.

export type StopPhase = "pending" | "timedOut" | "landed";

export interface StopState {
  readonly run: string | undefined;
  readonly phase: StopPhase | undefined;
  /** The pointer pressed the stop of this run, so it stands where the foot's other controls come. */
  readonly clicked?: true;
  /** Tells the press that waits from one before it on the same run, whose failure can come late. */
  readonly press?: symbol;
}

export const START: StopState = { run: undefined, phase: undefined };

/** How long a pressed Stop stays off while its run has not ended. */
export const PENDING_MS = 10_000;

/** How long the box's foot takes no press once a clicked stop's run has ended. */
export const LANDED_MS = 500;

/** What `run` is called while Force stop has the place of its Stop, which is a press of its own. */
export const forceOf = (run: string | undefined): string => `${run}/force`;

/**
 * The state once the page has looked at a run. A phase belongs to one run of one application, so
 * another run starts with none, and a run that has ended holds none. Once a clicked stop's run has
 * ended, the state is landed, until its time is over or a run works.
 */
export function seen(state: StopState, run: string | undefined, working: boolean): StopState {
  const same = run === state.run;
  if (!working && state.clicked && (same || run === undefined)) return { run, phase: "landed" };
  if (same) {
    const over = working ? state.phase === "landed" : state.phase !== "landed";
    return over && state.phase !== undefined ? { run, phase: undefined } : state;
  }
  const goesOn = working && state.clicked && run === forceOf(state.run);
  return { run, phase: undefined, ...(goesOn ? { clicked: true } : {}) };
}

interface Press {
  readonly press: symbol;
  /** Not by key. */
  readonly clicked: boolean;
}

/** The state after a press on Stop, which counts only while the run works. */
export function pressed(state: StopState, working: boolean, { press, clicked }: Press): StopState {
  if (!working) return state;
  return { run: state.run, phase: "pending", press, ...(clicked ? { clicked } : {}) };
}

/** The stop that `press` asked for failed, so its button takes a press again at once. */
export function failed(state: StopState, press: symbol): StopState {
  const waits = state.press === press && state.phase === "pending";
  return waits ? { run: state.run, phase: undefined } : state;
}

/** The state once a phase has had its time. A wait whose phase has gone changes nothing. */
export function waited(state: StopState): StopState {
  if (state.phase === "landed") return { run: state.run, phase: undefined };
  return state.phase === "pending" ? { ...state, phase: "timedOut" } : state;
}
