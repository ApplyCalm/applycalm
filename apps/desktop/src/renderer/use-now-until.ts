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

type Moments = readonly (Date | undefined)[];

/** When the next of `moments` comes, or Infinity once none is ahead of `now`. */
const nextOf = (moments: Moments, now: Date) =>
  Math.min(...moments.flatMap((at) => (at !== undefined && at > now ? [at.getTime()] : [])));

/** When the day after `now` begins where the person is. */
export const dayAfter = (now: Date) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

/** The time, read again as the next of `moments` comes. */
export function useNowUntil(...moments: Moments): Date {
  const [now, setNow] = useState(() => new Date());
  const next = nextOf(moments, now);
  useEffect(() => (next === Infinity ? undefined : readUntil(next, setNow)), [next]);
  return now;
}

/** The same, read again as each day begins too, for words that name a moment of today by its hour. */
export function useNowToday(...moments: Moments): Date {
  const [now, setNow] = useState(() => new Date());
  const next = nextOf([...moments, dayAfter(now)], now);
  useEffect(() => readUntil(next, setNow), [next]);
  return now;
}
