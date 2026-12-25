import { useEffect, useState } from "react";

const MINUTE = 60_000;

/**
 * Tells `read` the time as `next` comes, and each minute until then, since a timer's clock stops
 * while the computer sleeps. The time a page shows can be old, so each wait is from the clock.
 */
export function readUntil(next: number, read: (now: Date) => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(
      () => {
        const now = new Date();
        read(now);
        if (now.getTime() < next) wait();
      },
      Math.min(MINUTE, Math.max(0, next - Date.now())),
    );
  };
  wait();
  return () => clearTimeout(timer);
}

/** The time, read again as the next of `moments` comes. */
export function useNowUntil(...moments: readonly (Date | undefined)[]): Date {
  const [now, setNow] = useState(() => new Date());
  const ahead = moments.flatMap((at) => (at !== undefined && at > now ? [at.getTime()] : []));
  const next = Math.min(...ahead);
  useEffect(() => (next === Infinity ? undefined : readUntil(next, setNow)), [next]);
  return now;
}
