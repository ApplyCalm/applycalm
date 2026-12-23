// The turns each provider's own tool is running, and its sign-out, so neither starts during the other.
import { type CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { Effect } from "effect";

export function runCounts() {
  const running = new Map<CliProvider, number>();
  const add = (provider: CliProvider, by: number) =>
    running.set(provider, (running.get(provider) ?? 0) + by);
  const leaving = new Map<CliProvider, Promise<unknown>>();
  const busy = (provider: CliProvider) => (running.get(provider) ?? 0) > 0;
  // One step both reads the sign-out and counts the turn, so no sign-out can begin between the two.
  const start = (provider: CliProvider) => {
    const signOut = leaving.get(provider);
    if (signOut === undefined) add(provider, 1);
    return signOut;
  };
  const counted = <A, E>(provider: CliProvider, run: Effect.Effect<A, E>): Effect.Effect<A, E> =>
    Effect.acquireUseRelease(
      Effect.sync(() => start(provider)),
      (signOut) =>
        signOut === undefined
          ? run
          : Effect.promise(() => Promise.allSettled([signOut])).pipe(
              Effect.andThen(Effect.suspend(() => counted(provider, run))),
            ),
      (signOut) => Effect.sync(() => (signOut === undefined ? add(provider, -1) : undefined)),
    );
  return {
    /** The same harness, whose turns count as running until they end and wait for a sign-out. */
    counting: <E>(provider: CliProvider, harness: Harness<E>): Harness<E> => ({
      runTurn: (turn) => counted(provider, harness.runTurn(turn)),
      runSearch: (turn) => counted(provider, harness.runSearch(turn)),
    }),
    busy,
    leaving: (provider: CliProvider) => leaving.has(provider),
    /** Runs the sign-out while no turn can start, or answers undefined when one is at work. */
    whileIdle: async <T>(provider: CliProvider, signOut: () => Promise<T>) => {
      if (busy(provider) || leaving.has(provider)) return undefined;
      const work = Promise.resolve().then(signOut);
      leaving.set(provider, work);
      try {
        return await work;
      } finally {
        leaving.delete(provider);
      }
    },
  };
}

/** The turns of the whole app: the CV import's and every job's. */
export const cliRuns = runCounts();
export type RunCounts = ReturnType<typeof runCounts>;
