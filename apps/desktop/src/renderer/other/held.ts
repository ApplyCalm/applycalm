import type { JobShown } from "@applycalm/core/phone-side/open-job";
import { useEffect, useState } from "react";

/** A connection that comes back within this time is not worth a word. */
const QUIET_MS = 1500;

/**
 * Whether a press is on its way. Once the connection is lost nobody knows when its end is told, so
 * the person can write again.
 */
export const underWay = ({ old, sending }: Pick<JobShown, "old" | "sending">): boolean =>
  sending !== undefined && !old;

interface Marked {
  /** The person marked the application as applied on this page. */
  readonly applied: boolean;
  /** Nothing waited and nothing was under way the last time it showed. */
  readonly quiet: boolean;
}

/** What is left of `before` now. Once the application works or waits again, the mark is over. */
export const appliedStill = (before: Marked, quiet: boolean): Marked =>
  before.quiet === quiet ? before : { applied: before.applied && quiet, quiet };

/** Whether `now` has been true for a moment. */
export function useHeld(now: boolean): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!now) return undefined;
    const timer = setTimeout(setHeld, QUIET_MS, true);
    return () => {
      clearTimeout(timer);
      setHeld(false);
    };
  }, [now]);
  return now && held;
}
