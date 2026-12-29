// A job turn's fiber, and what ends the turn for its tools (ARCHITECTURE §4.3).
import type { ToolServer } from "@applycalm/harness-bridge/tools/server";
import { Effect, Fiber } from "effect";

import type { ForcedEnd } from "./forced-end.ts";
import { type UnderWay, untilOver } from "./under-way.ts";

export type TurnFiber = Fiber.Fiber<string, unknown>;

/** What stops new turns: the app's quit, or the delete of their application. */
export interface Quitting {
  /** Whether the app quits. */
  now: boolean;
  /** Every turn and step not yet over, which a quit waits for. */
  readonly turns: UnderWay;
  /** Those of one application, which its delete waits for. */
  readonly ofJob: Map<Promise<unknown>, number>;
  /** The applications the person deleted, or deletes now. */
  readonly deleted: Set<number>;
}

/** Keeps `doing` of `application` for its delete and a quit until it is over, and answers as it does. */
export function jobUnderWay<T>(
  { turns, ofJob }: Quitting,
  application: number,
  doing: Promise<T>,
): Promise<T> {
  const kept = untilOver(turns, doing).finally(() => ofJob.delete(kept));
  ofJob.set(kept, application);
  return kept;
}

export type Step = () => Promise<unknown> | void;

// A failed step cannot skip the rest. Preserve a single error's identity for the error log.
export function cleanup(steps: readonly Step[], error: unknown): Promise<never>;
export function cleanup(steps: readonly Step[]): Promise<void>;
export async function cleanup(steps: readonly Step[], ...failures: unknown[]): Promise<void> {
  for (const step of steps) {
    try {
      const pending = step();
      if (pending !== undefined) await pending;
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length) throw turnFailure(failures);
}

// Quit and the detached turn can report the very same rejection. Other failures may recur.
const stopFailures = new WeakSet<object>();
export const isStopFailure = (error: unknown): error is object =>
  typeof error === "object" && error !== null && stopFailures.has(error);

// Only inspect aggregates we made. Any value, including one with throwing getters, can reach the log.
const combined = new WeakMap<object, readonly unknown[]>();
export const combinedFailures = (error: object) => combined.get(error);

export function turnFailure(
  failures: readonly unknown[],
  message = "Multiple failures while ending a job",
): unknown {
  if (failures.length === 1) return failures[0];
  const error = new AggregateError(failures, message);
  if (
    failures.some(
      (cause) =>
        isStopFailure(cause) ||
        (typeof cause === "object" && cause !== null && combined.has(cause)),
    )
  )
    combined.set(error, failures);
  return error;
}

/**
 * What a turn's tools work with: the signal that ends the turn for them, and their server. A
 * search turn has no server.
 */
export interface TurnTools {
  readonly over: AbortController;
  readonly tools?: ToolServer | undefined;
  /** The harness's work, which a force stop ends. */
  readonly work?: ForcedEnd;
  /** Hears that the turn began to stop, or did not answer its stop, so the page shows it. */
  readonly changed?: () => void;
}

export interface TurnEnds {
  /** Keeps the tools of the turn `fiber` runs, which a stop ends. */
  readonly keep: (fiber: TurnFiber, turn: TurnTools) => void;
  /**
   * A tool cannot wait for its own server to close. The turn awaits the result in close. No one
   * pressed Stop, so it forces itself as a stop `alone` does.
   */
  readonly requestStop: (fiber: TurnFiber) => void;
  /**
   * Stops the turn `fiber` runs, and answers once the fiber has ended. A stop `alone`, which
   * offers no one a Force stop, forces itself once the turn has not answered it.
   */
  readonly stop: (fiber: TurnFiber, alone?: "alone") => Promise<void>;
  /** Wait for the harness to exit before moving or switching jobs. The old turn reports close errors. */
  readonly stopForHandover: (fiber: TurnFiber) => Promise<void>;
  /** Whether the turn has not answered its stop in time. */
  readonly ignoresStop: (fiber: TurnFiber) => boolean;
  /** Ends the turn and every program it started at once, and answers once the fiber has ended. */
  readonly force: (fiber: TurnFiber) => Promise<void>;
  /** Closes the tools when the turn ends, or awaits the stop already under way. */
  readonly close: (fiber: TurnFiber) => Promise<void>;
}

/**
 * How long a turn has to answer a stop. Codex alone can take 3 s to exit. The page gives a pressed
 * Stop back after 10 s, as T3 Code does, so Force stop is there a moment before (stop-phase.ts).
 */
export const PATIENCE_MS = 9_500;

type Outcome = void | { error: unknown };

/** A stop under way. */
interface Stopping {
  /** The stop's end. */
  readonly over: Promise<Outcome>;
  /** Whether the turn has had its time to answer. */
  ignored: boolean;
  alone: boolean;
  /** The end of the turn's programs by force, once it began. */
  forcing?: Promise<Outcome> | undefined;
}

const failed = (error: unknown) => ({ error });

/** Stops the turn `fiber` runs with what `turn` keeps of it, and answers once the fiber has ended. */
async function interrupt(fiber: TurnFiber, turn: TurnTools | undefined): Promise<void> {
  // Codex can take 3 s to exit. Close the tools now so no call lands while it exits.
  // Interrupt first so a harness calling the tools ends stopped when its connection closes.
  turn?.over.abort();
  turn?.work?.look();
  const interrupted = Effect.runPromise(Fiber.interrupt(fiber));
  const closing = turn?.tools?.stop();
  try {
    await (turn?.work ? Promise.race([closing, turn.work.forced]) : closing);
  } finally {
    // Even a failed close must wait for the harness to exit.
    await interrupted;
  }
}

/** Ends by force what `turn` started, once however often it is asked. */
function forceStop(stop: Stopping, turn: TurnTools | undefined): void {
  stop.forcing ??= turn?.work?.force().catch(failed);
}

/** Stops the turn `fiber` runs, and tells once it has not answered in time. */
function stopped(fiber: TurnFiber, turn: TurnTools | undefined): Stopping {
  const patience = setTimeout(() => {
    stop.ignored = true;
    if (stop.alone) return forceStop(stop, turn);
    if (fiber.pollUnsafe() === undefined) turn?.changed?.();
    // Once the harness is gone only its tools hold up the end, and the page has no Stop.
    void Effect.runPromise(Fiber.await(fiber)).then(() => forceStop(stop, turn));
  }, PATIENCE_MS);
  const interrupted = async () => {
    try {
      await interrupt(fiber, turn);
    } finally {
      clearTimeout(patience);
      stop.ignored = false;
    }
  };
  const force = async () => {
    const forced = await stop.forcing;
    if (forced !== undefined) throw forced.error;
  };
  // A program of the agent that still runs is told of, also when the tools did not close.
  const over = cleanup([interrupted, force, () => turn?.work?.swept()]).catch((error: unknown) => {
    if (typeof error === "object" && error !== null) stopFailures.add(error);
    return failed(error);
  });
  const stop: Stopping = { over, ignored: false, alone: false };
  return stop;
}

export function turnEnds(): TurnEnds {
  const turns = new WeakMap<TurnFiber, TurnTools>();
  const stopping = new WeakMap<TurnFiber, Stopping>();
  const stopOf = (fiber: TurnFiber): Stopping => {
    const under = stopping.get(fiber);
    if (under !== undefined) return under;
    const stop = stopped(fiber, turns.get(fiber));
    stopping.set(fiber, stop);
    turns.get(fiber)?.changed?.();
    return stop;
  };
  const stopAlone = (fiber: TurnFiber) => {
    const stop = stopOf(fiber);
    stop.alone = true;
    if (stop.ignored) forceStop(stop, turns.get(fiber));
    return stop;
  };
  const close = async (fiber: TurnFiber) => {
    const pending = stopping.get(fiber);
    if (pending === undefined) {
      const turn = turns.get(fiber);
      return cleanup([() => turn?.tools?.stop(), () => turn?.work?.swept()]);
    }
    const failure = await pending.over;
    if (failure !== undefined) throw failure.error;
  };
  return {
    keep: (fiber, turn) => {
      turns.set(fiber, turn);
    },
    requestStop: (fiber) => {
      stopAlone(fiber);
    },
    close,
    stopForHandover: async (fiber) => {
      await stopAlone(fiber).over;
    },
    stop: (fiber, alone) => {
      if (alone === undefined) stopOf(fiber);
      else stopAlone(fiber);
      return close(fiber);
    },
    ignoresStop: (fiber) => stopping.get(fiber)?.ignored === true,
    force: (fiber) => {
      forceStop(stopOf(fiber), turns.get(fiber));
      return close(fiber);
    },
  };
}
