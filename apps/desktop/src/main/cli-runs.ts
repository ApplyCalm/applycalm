// The turns each provider's own tool is running, so a sign-out never takes the account from under one.
import { type CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { Effect } from "effect";

export function runCounts() {
  const running = new Map<CliProvider, number>();
  const add = (provider: CliProvider, by: number) =>
    running.set(provider, (running.get(provider) ?? 0) + by);
  const counted = <A, E>(provider: CliProvider, run: Effect.Effect<A, E>) =>
    Effect.acquireUseRelease(
      Effect.sync(() => add(provider, 1)),
      () => run,
      () => Effect.sync(() => add(provider, -1)),
    );
  return {
    /** The same harness, whose turns count as running until they end. */
    counting: <E>(provider: CliProvider, harness: Harness<E>): Harness<E> => ({
      runTurn: (turn) => counted(provider, harness.runTurn(turn)),
      runSearch: (turn) => counted(provider, harness.runSearch(turn)),
    }),
    busy: (provider: CliProvider) => (running.get(provider) ?? 0) > 0,
  };
}

/** The turns of the whole app: the CV import's and every job's. */
export const cliRuns = runCounts();
export type RunCounts = ReturnType<typeof runCounts>;
