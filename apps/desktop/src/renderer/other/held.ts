import { useEffect, useState } from "react";

/** A connection that comes back within this time is not worth a word. */
const QUIET_MS = 1500;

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
