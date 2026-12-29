// Reads the counts and the limits for the Usage page, again as an agent works and as time passes.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AccountLimits, LimitBridge } from "../../../shared/limits.ts";
import type { Usage, UsageBridge } from "../../../shared/usage.ts";
import { latestReads } from "../../latest.ts";
import { readUntil } from "../../use-now-until.ts";
import { bucketsOf, type Period, periodStart } from "./figures.ts";

/** The calls that tell the page what it shows, and that it changed. */
export type WatchedActions = Pick<UsageBridge, "getUsage" | "onUsageChanged"> &
  Pick<LimitBridge, "getLimits" | "onLimitsChanged">;

/** The calls of the page: the main process's, or the preview's made-up ones. */
export type UsageActions = UsageBridge & WatchedActions;

const DAY = 24 * 3_600_000;

interface ReadCounts extends Usage {
  /** The period the counts are of, and when it ended. */
  readonly days: Period;
  readonly now: Date;
}

export interface ReadUsage extends ReadCounts {
  readonly limits: readonly AccountLimits[];
}

export type UsageState = ReadUsage | "reading" | "failed";

async function orFailed<A>(read: Promise<A>): Promise<A | "failed"> {
  try {
    return await read;
  } catch (error) {
    console.error(error);
    return "failed";
  }
}

async function readCounts({ getUsage }: WatchedActions, days: Period): Promise<ReadCounts> {
  const now = new Date();
  return { ...(await getUsage(periodStart(days, now))), days, now };
}

/**
 * When the counts read at `now` change by time alone: the last column ends, or a run leaves the last
 * 24 hours. That can have come before the read was answered.
 */
function nextOf(days: Period, now: Date, rows: Usage["rows"] = []): number {
  const ends = bucketsOf(days, now).at(-1)?.to ?? Infinity;
  if (days !== 1) return ends;
  return Math.min(ends, ...rows.map(({ at }) => new Date(at).getTime() + DAY + 1));
}

/** Hands `show` the counts of the last `days` and the limits, now and as either changes. */
export function watchUsage(
  actions: WatchedActions,
  days: Period,
  show: (state: UsageState) => void,
): () => void {
  let counts: ReadCounts | "failed" | undefined;
  let limits: readonly AccountLimits[] | "failed" | undefined;
  const tell = () => {
    if (counts === undefined || limits === undefined) return;
    show(counts === "failed" || limits === "failed" ? "failed" : { ...counts, limits });
  };
  let clock: (() => void) | undefined;
  const waitUntil = (next: number) => {
    clock?.();
    clock = readUntil(next, (now) => {
      if (now.getTime() >= next) loadCounts();
    });
  };
  const countReads = latestReads((read: typeof counts) => {
    counts = read;
    waitUntil(
      typeof read === "object" ? nextOf(days, read.now, read.rows) : nextOf(days, new Date()),
    );
    tell();
  });
  const limitReads = latestReads((read: typeof limits) => {
    limits = read;
    tell();
  });
  const loadCounts = () => void countReads.read(() => orFailed(readCounts(actions, days)));
  const loadLimits = () => void limitReads.read(() => orFailed(actions.getLimits()));
  const load = () => {
    loadCounts();
    loadLimits();
  };
  load();
  const stops = [
    actions.onUsageChanged(load),
    actions.onLimitsChanged(loadLimits),
    countReads.stop,
    limitReads.stop,
  ];
  return () => {
    clock?.();
    for (const stop of stops) stop();
  };
}

/**
 * Watches the usage of one period at a time. `told` hears of the next read, also when it is another
 * watch's that took this one's place, so nothing waits for a watch that ended.
 */
export function usageWatch(actions: WatchedActions, show: (state: UsageState) => void) {
  let end: (() => void) | undefined;
  let waiting: readonly (() => void)[] = [];
  const stop = () => {
    end?.();
    end = undefined;
  };
  const watch = (days: Period, told?: () => void) => {
    stop();
    if (told !== undefined) waiting = [...waiting, told];
    end = watchUsage(actions, days, (read) => {
      show(read);
      const heard = waiting;
      waiting = [];
      for (const tell of heard) tell();
    });
  };
  return { watch, stop };
}

/** The counts of the last `days`. The ones before stay until the new ones are read. */
export function useUsage(actions: UsageActions, days: Period, visible: boolean) {
  const [state, setState] = useState<UsageState>("reading");
  const { watch, stop } = useMemo(() => usageWatch(actions, setState), [actions]);
  useEffect(() => {
    if (!visible) return undefined;
    watch(days);
    return stop;
  }, [visible, days, watch, stop]);
  /** Watches anew after a failure, which reads both parts again. What failed stands until then. */
  const again = useCallback(
    () => new Promise<void>((resolve) => watch(days, resolve)),
    [watch, days],
  );
  return { state, again };
}
