// The turns at work whose tool starts with arguments or variables the person typed, a helper's and an
// import's too. Such a tool may have a shell, so no phone may touch the live tab beside one.
import type { Harness } from "@applycalm/harness-bridge/harness";
import { Effect } from "effect";
import type { PickedCodex } from "./import-harness.ts";
import type { ToolReading } from "./own-tools.ts";
import { harnessOf } from "./run-agent.ts";

/** The harness of one turn, which starts with what `tools` says, or with what is set as it is made. */
export type HarnessFor<Confirmed> = (
  confirmed: Confirmed,
  ownSetup?: boolean,
  picked?: PickedCodex,
  tools?: ToolReading,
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
    /** The same harnesses, whose turns count where their own reading of the tools has any typed. */
    counting:
      <Confirmed>(harness: HarnessFor<Confirmed>, now: () => ToolReading): HarnessFor<Confirmed> =>
      (confirmed, ownSetup, picked, tools = now()) => {
        const made = harness(confirmed, ownSetup, picked, tools);
        if (!tools.anyTyped(harnessOf(picked ?? {}))) return made;
        return {
          runTurn: (turn) => counted(made.runTurn(turn)),
          runSearch: (turn) => counted(made.runSearch(turn)),
        };
      },
  };
}

/** The turns of the whole app. */
export const turnsWithTyped = typedTurns();
