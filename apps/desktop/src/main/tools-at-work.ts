// The turns at work by the provider whose tool they run, so that no update replaces a tool in use.
import { Effect } from "effect";
import type { ProviderId } from "../shared/providers.ts";
import { harnessOf } from "./run-agent.ts";
import type { HarnessFor } from "./typed-turns.ts";

// An installer that hangs holds a turn no longer, which then says itself what is wrong.
const LONGEST_WAIT = "5 minutes";

export function toolsAtWork() {
  const working = new Map<ProviderId, number>();
  const updates = new Map<ProviderId, Promise<unknown>>();
  const add = (id: ProviderId, turns: number) =>
    Effect.sync(() => working.set(id, (working.get(id) ?? 0) + turns));
  const counted = <A, E>(id: ProviderId, run: Effect.Effect<A, E>): Effect.Effect<A, E> => {
    const free = Effect.suspend(() => {
      const update = updates.get(id);
      return update === undefined ? Effect.void : Effect.promise(() => update);
    });
    return Effect.timeoutOption(free, LONGEST_WAIT).pipe(
      Effect.andThen(
        Effect.acquireUseRelease(
          add(id, 1),
          () => run,
          () => add(id, -1),
        ),
      ),
    );
  };
  return {
    /** Runs `update` of `id`'s tool, or answers undefined while a turn uses the tool. */
    updating: async <T>(id: ProviderId, update: () => Promise<T>): Promise<T | undefined> => {
      if ((working.get(id) ?? 0) > 0) return undefined;
      const run = update();
      updates.set(id, Promise.allSettled([run]));
      try {
        return await run;
      } finally {
        updates.delete(id);
      }
    },
    /** The same harnesses, each turn counted for its tool, and waiting for an update of it to end. */
    counting:
      <Confirmed>(harness: HarnessFor<Confirmed>): HarnessFor<Confirmed> =>
      (confirmed, ownSetup, picked, of) => {
        const made = harness(confirmed, ownSetup, picked, of);
        const id = harnessOf(picked ?? {});
        return {
          runTurn: (turn) => counted(id, made.runTurn(turn)),
          runSearch: (turn) => counted(id, made.runSearch(turn)),
        };
      },
  };
}

export type ToolsAtWork = ReturnType<typeof toolsAtWork>;

/** The turns of the whole app. */
export const appToolsAtWork = toolsAtWork();
