// The turns at work by the provider whose tool they run, so that no update replaces a tool in use.
import { Effect, Option } from "effect";
import type { ProviderId } from "../shared/providers.ts";
import { harnessOf } from "./run-agent.ts";
import type { HarnessFor } from "./typed-turns.ts";

// An installer that hangs holds a turn no longer, which then says itself what is wrong.
const LONGEST_WAIT = "5 minutes";

export function toolsAtWork() {
  const working = new Map<ProviderId, number>();
  const updates = new Map<ProviderId, Promise<unknown>>();
  const add = (id: ProviderId, turns: number) => working.set(id, (working.get(id) ?? 0) + turns);
  // One step both reads the update and counts the turn, so no update can begin between the two.
  const start = (id: ProviderId, patient: boolean) => {
    const update = patient ? updates.get(id) : undefined;
    if (update === undefined) add(id, 1);
    return update;
  };
  /** Counts `turn` once no update of its tool runs, which `waited` says it did. */
  const counted = <A, E>(
    id: ProviderId,
    turn: (waited: boolean) => Effect.Effect<A, E>,
    { waited = false, patient = true } = {},
  ): Effect.Effect<A, E> =>
    Effect.acquireUseRelease(
      Effect.sync(() => start(id, patient)),
      (update) =>
        update === undefined
          ? turn(waited)
          : Effect.timeoutOption(
              Effect.promise(() => update),
              LONGEST_WAIT,
            ).pipe(
              Effect.flatMap((ended) =>
                counted(id, turn, { waited: true, patient: Option.isSome(ended) }),
              ),
            ),
      (update) => Effect.sync(() => (update === undefined ? add(id, -1) : undefined)),
    );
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
        const make = () => harness(confirmed, ownSetup, picked, of);
        const made = make();
        const id = harnessOf(picked ?? {});
        // An installer can take the program away for a while, so it is looked for again after one.
        const during = updates.has(id);
        const now = (waited: boolean) => (waited || during ? make() : made);
        return {
          runTurn: (turn) => counted(id, (waited) => now(waited).runTurn(turn)),
          runSearch: (turn) => counted(id, (waited) => now(waited).runSearch(turn)),
        };
      },
  };
}

export type ToolsAtWork = ReturnType<typeof toolsAtWork>;

/** The turns of the whole app. */
export const appToolsAtWork = toolsAtWork();
