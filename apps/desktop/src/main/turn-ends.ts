// A job turn's fiber, and what ends the turn for its tools (ARCHITECTURE §4.3).
import type { ToolServer } from "@applycalm/harness-bridge/tools/server";
import { Effect, Fiber } from "effect";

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
}

export interface TurnEnds {
  /** Keeps the tools of the turn `fiber` runs, which a stop ends. */
  readonly keep: (fiber: TurnFiber, turn: TurnTools) => void;
  /** A tool cannot wait for its own server to close. The turn awaits the result in close. */
  readonly requestStop: (fiber: TurnFiber) => void;
  /** Stops the turn `fiber` runs, and answers once the fiber has ended. */
  readonly stop: (fiber: TurnFiber) => Promise<void>;
  /** Wait for the harness to exit before moving or switching jobs. The old turn reports close errors. */
  readonly stopForHandover: (fiber: TurnFiber) => Promise<void>;
  /** Closes the tools when the turn ends, or awaits the stop already under way. */
  readonly close: (fiber: TurnFiber) => Promise<void>;
}

export function turnEnds(): TurnEnds {
  const turns = new WeakMap<TurnFiber, TurnTools>();
  const stopping = new WeakMap<TurnFiber, Promise<void | { error: unknown }>>();
  const interrupt = async (fiber: TurnFiber) => {
    // Codex can take 3 s to exit. Close the tools now so no call lands while it exits.
    // Interrupt first so a harness calling the tools ends stopped when its connection closes.
    const turn = turns.get(fiber);
    turn?.over.abort();
    const interrupted = Effect.runPromise(Fiber.interrupt(fiber));
    try {
      await turn?.tools?.stop();
    } finally {
      // Even a failed close must wait for the harness to exit.
      await interrupted;
    }
  };
  const requestStop = (fiber: TurnFiber) => {
    if (stopping.has(fiber)) return;
    stopping.set(
      fiber,
      interrupt(fiber).catch((error: unknown) => {
        if (typeof error === "object" && error !== null) stopFailures.add(error);
        return { error };
      }),
    );
  };
  const close = async (fiber: TurnFiber) => {
    const pending = stopping.get(fiber);
    if (pending === undefined) return turns.get(fiber)?.tools?.stop();
    const failure = await pending;
    if (failure !== undefined) throw failure.error;
  };
  return {
    keep: (fiber, turn) => {
      turns.set(fiber, turn);
    },
    requestStop,
    close,
    stopForHandover: async (fiber) => {
      requestStop(fiber);
      await stopping.get(fiber);
    },
    stop: (fiber) => {
      requestStop(fiber);
      return close(fiber);
    },
  };
}
