import { useEffect, useRef, useState } from "react";

const SLOW_MS = 1000;
const NONE: ReadonlySet<string> = new Set();

/** Those of `waiting` that have waited for over a second, so a quick check changes no mark. */
export function useSlowChecks(waiting: readonly string[]): ReadonlySet<string> {
  const [slow, mark] = useState(NONE);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const listed = waiting.join("\n");
  useEffect(() => {
    const all = timers.current;
    const now = new Set(listed === "" ? [] : listed.split("\n"));
    for (const [key, timer] of all) {
      if (now.has(key)) continue;
      clearTimeout(timer);
      all.delete(key);
    }
    for (const key of now)
      if (!all.has(key))
        all.set(
          key,
          setTimeout(() => mark((before) => new Set([...before, key])), SLOW_MS),
        );
  }, [listed]);
  useEffect(() => {
    const all = timers.current;
    return () => {
      for (const timer of all.values()) clearTimeout(timer);
      all.clear();
    };
  }, []);
  const kept = [...slow].filter((key) => waiting.includes(key));
  if (kept.length < slow.size) mark(kept.length === 0 ? NONE : new Set(kept));
  return slow;
}
