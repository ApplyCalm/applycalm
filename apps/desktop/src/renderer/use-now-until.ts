import { useEffect, useState } from "react";

const MINUTE = 60_000;

/**
 * The time, read again as `at` comes. It is read each minute until then, since a timer's clock
 * stops while the computer sleeps.
 */
export function useNowUntil(at: Date | undefined): Date {
  const due = at?.getTime();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const left = due === undefined ? 0 : due - now.getTime();
    if (left <= 0) return undefined;
    const timer = setTimeout(() => setNow(new Date()), Math.min(MINUTE, left));
    return () => clearTimeout(timer);
  }, [due, now]);
  return now;
}
