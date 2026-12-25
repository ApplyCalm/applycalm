// Whether the providers' check still runs, and the time its answers are as old as.
import { useEffect, useState } from "react";
import { nextElapsedRead } from "../../format.ts";
import { type Checked, newestCheck } from "./provider-rows.ts";

/**
 * The time, read again each time the words for how long ago the check answered would change, as
 * T3 Code's "Checked 5m ago" does, and at least once a minute. A newer check than the time read
 * counts as made just now, so its first wait is a whole minute from when it answered.
 */
function useCheckedNow(newest: Date | undefined): Date {
  const [now, setNow] = useState(() => new Date());
  const at = newest?.getTime();
  useEffect(() => {
    if (at === undefined) return undefined;
    const timer = setTimeout(() => setNow(new Date()), nextElapsedRead(new Date(at), now));
    return () => clearTimeout(timer);
  }, [at, now]);
  return now;
}

/** Whether every provider and every Codex account has answered. */
const answered = ({ read, codex, accounts }: Checked) =>
  read !== "checking" &&
  codex !== "loading" &&
  accounts.list.every(({ id }) => (accounts.views[id] ?? "loading") !== "loading");

/**
 * `full` says whether a check of everything runs, from the time it starts until each of its parts
 * has answered. A later check of one account, or of the tools on a return to the window, is none.
 */
export function useCheckTimes(checked: Checked, generation: number) {
  const [done, finish] = useState<number>();
  if (done !== generation && answered(checked)) finish(generation);
  return { generation, full: done !== generation, now: useCheckedNow(newestCheck(checked)) };
}
