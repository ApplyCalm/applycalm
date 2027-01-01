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

/** Whether `now` has been true for a moment, or for `ms`. It starts anew for another thing it is
 * `about`. */
export function useHeld(now: boolean, ms = QUIET_MS, about?: number): boolean {
  const [held, setHeld] = useState<{ readonly about: number | undefined }>();
  useEffect(() => {
    if (!now) return undefined;
    const timer = setTimeout(setHeld, ms, { about });
    return () => {
      clearTimeout(timer);
      setHeld(undefined);
    };
  }, [now, ms, about]);
  return now && held !== undefined && held.about === about;
}
