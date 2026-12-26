// What waits to go to the person's collector, and when it goes, with the numbers of T3 Code's
// exporter. One request goes at a time, and what waits has a limit, so a slow collector costs the
// app nothing. After a failure what waited is dropped and the collector is left alone for a while.
import type { CollectorAnswer } from "../shared/traces.ts";
import { postTraces } from "./trace-post.ts";
import { type About, exportOf, type Step } from "./trace-spans.ts";

const MOST_WAITING = 2048;
const MOST_AT_ONCE = 1000;

export interface SenderTimes {
  /** From the first step that waits to its request. */
  readonly everyMs: number;
  /** How long a collector that did not take a request is left alone. */
  readonly pauseMs: number;
  readonly answerMs: number;
  readonly now: () => number;
  /** Hears what came of each request. */
  readonly answered?: (answer: CollectorAnswer) => void;
}

export const TIMES: SenderTimes = {
  everyMs: 5000,
  pauseMs: 60_000,
  answerMs: 10_000,
  now: () => performance.now(),
};

/** Sends steps to `address` until it is closed, which drops what waits and what is on its way. */
export function traceSender(address: string, about: About, times: SenderTimes) {
  const closing = new AbortController();
  let waiting: Step[] = [];
  let timer: NodeJS.Timeout | undefined;
  let sending = false;
  let pausedUntil = -Infinity;
  const send = async () => {
    timer = undefined;
    sending = true;
    const steps = waiting.splice(0, MOST_AT_ONCE);
    const { answerMs } = times;
    const answer = await postTraces(address, exportOf(about, steps), {
      answerMs,
      stop: closing.signal,
    });
    sending = false;
    if (closing.signal.aborted) return;
    if (answer.kind !== "connected") {
      waiting = [];
      pausedUntil = times.now() + times.pauseMs;
    }
    later();
    times.answered?.(answer);
  };
  function later() {
    if (timer !== undefined || sending || waiting.length === 0) return;
    // It never keeps the app running, and a quit sends nothing more.
    timer = setTimeout(() => void send(), times.everyMs).unref();
  }
  return {
    add: (step: Step): void => {
      const open = !closing.signal.aborted && times.now() >= pausedUntil;
      if (!open || waiting.length >= MOST_WAITING) return;
      waiting.push(step);
      later();
    },
    close: (): void => {
      closing.abort();
      clearTimeout(timer);
      waiting = [];
    },
  };
}
export type TraceSender = ReturnType<typeof traceSender>;
