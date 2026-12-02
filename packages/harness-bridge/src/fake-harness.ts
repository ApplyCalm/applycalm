// The fake harness of ENGINEERING §2.2: it replays a fixed list of tool calls on the run's tool
// server, over HTTP as Codex does, so end-to-end tests give the same result every run.
import { Effect, Schema } from "effect";
import type { Harness } from "./harness.ts";
import { connect } from "./mcp-client.ts";

/** One call the fake makes: a tool's name and what the agent would pass it. */
export const FakeCallSchema = Schema.Struct({ name: Schema.String, arguments: Schema.Unknown });
export type FakeCall = typeof FakeCallSchema.Type;

/** A harness whose every turn makes `calls`, in order, and ends as `ended` says, as Codex's do. */
export function fakeHarness(calls: readonly FakeCall[], ended = "completed"): Harness<Error> {
  return {
    runTurn: (turn) =>
      Effect.tryPromise({
        try: async () => {
          const connection = await connect(turn.server);
          // A refusal comes back as the call's answer, which an agent reads and the fake ignores.
          for (const call of calls) await connection.call("tools/call", call);
          return ended;
        },
        catch: (error) => (error instanceof Error ? error : new Error(String(error))),
      }),
  };
}
