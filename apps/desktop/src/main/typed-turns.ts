// The turns at work whose tool starts with arguments or variables the person typed, a helper's and an
// import's too. Such a tool may have a shell, so no phone may touch the live tab beside one.
import type { Harness } from "@applycalm/harness-bridge/harness";
import { Effect } from "effect";
import type { PickedCodex } from "./import-harness.ts";
import { type HarnessId, harnessOf } from "./run-agent.ts";

type HarnessFor<Confirmed> = (
  confirmed: Confirmed,
  ownSetup?: boolean,
  picked?: PickedCodex,
) => Harness<unknown>;

export function typedTurns() {
  let atWork = 0;
  const counted = <A, E>(run: Effect.Effect<A, E>): Effect.Effect<A, E> =>
    Effect.acquireUseRelease(
      Effect.sync(() => (atWork += 1)),
      () => run,
      () => Effect.sync(() => (atWork -= 1)),
    );
  return {
    works: () => atWork > 0,
    /** The same harnesses, whose turns count while `anyTyped` holds for their provider. */
    counting:
      <Confirmed>(
        harness: HarnessFor<Confirmed>,
        anyTyped: (provider: HarnessId) => boolean,
      ): HarnessFor<Confirmed> =>
      (confirmed, ownSetup, picked) => {
        const made = harness(confirmed, ownSetup, picked);
        if (!anyTyped(harnessOf(picked ?? {}))) return made;
        return {
          runTurn: (turn) => counted(made.runTurn(turn)),
          runSearch: (turn) => counted(made.runSearch(turn)),
        };
      },
  };
}

/** The turns of the whole app. */
export const turnsWithTyped = typedTurns();
