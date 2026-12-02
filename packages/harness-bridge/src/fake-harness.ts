// The fake harness of ENGINEERING §2.2: it replays a fixed list of tool calls on the run's tool
// server, over HTTP as Codex does, so end-to-end tests give the same result every run.
import { Effect, Schema } from "effect";
import type { Harness } from "./harness.ts";
import { connect } from "./mcp-client.ts";

/** One call the fake makes: a tool's name and what the agent would pass it. */
export const FakeCallSchema = Schema.Struct({ name: Schema.String, arguments: Schema.Unknown });
export type FakeCall = typeof FakeCallSchema.Type;

/**
 * How a fake turn ends: as Codex says a turn ended, failing as Codex fails before a turn, or
 * failing after its calls, as Codex fails when it stops mid-turn.
 */
export interface FakeEnd {
  readonly ended?: string;
  readonly fails?: Error;
  readonly stops?: Error;
}

/** A harness whose every turn makes `calls`, in order, then ends as `end` says. */
export function fakeHarness(calls: readonly FakeCall[], end: FakeEnd = {}): Harness<Error> {
  const { ended = "completed", fails, stops } = end;
  return {
    runTurn: (turn) =>
      fails === undefined
        ? Effect.tryPromise({
            try: async () => {
              const connection = await connect(turn.server);
              // A refusal comes back as the call's answer, which an agent reads and the fake ignores.
              for (const call of calls) await connection.call("tools/call", call);
              if (stops !== undefined) throw stops;
              return ended;
            },
            catch: (error) => (error instanceof Error ? error : new Error(String(error))),
          })
        : Effect.fail(fails),
  };
}
