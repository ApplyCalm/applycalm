import { useEffect, useState } from "react";

const MINUTE = 60_000;

/**
 * The time, read again as the next of `moments` comes. It is read each minute until then, since a
 * timer's clock stops while the computer sleeps.
 */
export function useNowUntil(...moments: readonly (Date | undefined)[]): Date {
  const [now, setNow] = useState(() => new Date());
  const ahead = moments.flatMap((at) => (at !== undefined && at > now ? [at.getTime()] : []));
  const next = Math.min(...ahead);
  useEffect(() => {
    if (next === Infinity) return undefined;
    const timer = setTimeout(() => setNow(new Date()), Math.min(MINUTE, next - now.getTime()));
    return () => clearTimeout(timer);
  }, [next, now]);
  return now;
}
