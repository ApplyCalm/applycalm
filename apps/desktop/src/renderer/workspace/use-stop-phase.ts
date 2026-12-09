import { useEffect, useState } from "react";
import { failed, PENDING_MS, pressed, seen, START, type StopPhase, waited } from "./stop-phase.ts";

interface Stopping {
  readonly phase: StopPhase | undefined;
  /** The person pressed Stop. */
  readonly press: () => void;
  /** The stop that press asked for failed. */
  readonly fail: () => void;
}

/**
 * The phase of a pressed Stop for the run on screen, kept as T3 Code's useStopPhase keeps it: the
 * state follows the run as the page draws, and a timer frees a Stop whose run has not ended.
 */
export function useStopPhase(run: string | undefined, working: boolean): Stopping {
  const [state, setState] = useState(START);
  const now = seen(state, run, working);
  if (now !== state) setState(now);
  const { phase } = now;
  useEffect(() => {
    if (phase !== "pending") return undefined;
    const timer = window.setTimeout(() => setState(waited), PENDING_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);
  return {
    phase,
    press: () => setState((held) => pressed(seen(held, run, working), working)),
    fail: () => setState((held) => failed(held, run)),
  };
}
