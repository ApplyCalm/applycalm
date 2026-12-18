// A job turn's fiber, and what ends the turn for its tools (ARCHITECTURE §4.3).
import type { ToolServer } from "@applycalm/harness-bridge/tools/server";
import { Effect, Fiber } from "effect";

export type TurnFiber = Fiber.Fiber<string, unknown>;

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
    // A failed close must not release Stop while the harness still runs.
    const results = await Promise.allSettled([
      Effect.runPromise(Fiber.interrupt(fiber)),
      turn?.tools?.stop(),
    ]);
    const errors = results
      .filter((result) => result.status === "rejected")
      .map((result) => result.reason);
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new AggregateError(errors, "Failed to stop the harness and tools");
  };
  const requestStop = (fiber: TurnFiber) => {
    if (stopping.has(fiber)) return;
    stopping.set(
      fiber,
      interrupt(fiber).catch((error: unknown) => ({ error })),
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
    stop: (fiber) => {
      requestStop(fiber);
      return close(fiber);
    },
  };
}
