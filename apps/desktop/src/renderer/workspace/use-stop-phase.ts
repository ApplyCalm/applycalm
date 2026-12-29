import { useEffect, useState } from "react";
import {
  failed,
  LANDED_MS,
  PENDING_MS,
  pressed,
  seen,
  START,
  type StopPhase,
  waited,
} from "./stop-phase.ts";

interface Stopping {
  readonly phase: StopPhase | undefined;
  /** The person pressed Stop, `clicked` when not by key. It answers what to call when that fails. */
  readonly press: (clicked: boolean) => () => void;
}

/**
 * The phase of a pressed Stop for the run on screen, kept as T3 Code's useStopPhase keeps it: the
 * state follows the run as the page draws, and a timer frees a Stop whose run has not ended, and the
 * box's foot once a clicked one's has.
 */
export function useStopPhase(run: string | undefined, working: boolean): Stopping {
  const [state, setState] = useState(START);
  const now = seen(state, run, working);
  if (now !== state) setState(now);
  const { phase } = now;
  useEffect(() => {
    if (phase !== "pending" && phase !== "landed") return undefined;
    const time = phase === "pending" ? PENDING_MS : LANDED_MS;
    const timer = window.setTimeout(() => setState(waited), time);
    return () => window.clearTimeout(timer);
  }, [phase]);
  return {
    phase,
    press: (clicked) => {
      const press = Symbol("press");
      setState((held) => pressed(seen(held, run, working), working, { press, clicked }));
      return () => setState((held) => failed(held, press));
    },
  };
}
