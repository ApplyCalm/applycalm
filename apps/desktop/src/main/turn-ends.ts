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
  /** Stops the turn `fiber` runs, and answers once the fiber has ended. */
  readonly stop: (fiber: TurnFiber) => Promise<void>;
}

export function turnEnds(): TurnEnds {
  const turns = new WeakMap<TurnFiber, TurnTools>();
  return {
    keep: (fiber, turn) => {
      turns.set(fiber, turn);
    },
    stop: async (fiber) => {
      // The fiber ends once Codex has exited, up to 3 s later, and no tool call may land meanwhile.
      // The interrupt goes first, so a harness that calls the tools itself ends stopped, not failed.
      const turn = turns.get(fiber);
      turn?.over.abort();
      await Promise.all([Effect.runPromise(Fiber.interrupt(fiber)), turn?.tools?.stop()]);
    },
  };
}
