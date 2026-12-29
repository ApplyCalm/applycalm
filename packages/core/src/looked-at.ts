// The agent's look at the person's other applications, as a run keeps it (run-events.ts).
import { Schema } from "effect";

/**
 * The agent looked at the person's applications `applications` with a thread tool (§3.6). It holds
 * their ids alone, so a name goes with its application. `asksSteps` is on a fill's look, after which
 * each step in the page asks the person until the turn ends.
 */
export const LookedAt = Schema.Struct({
  kind: Schema.Literal("lookedAt"),
  how: Schema.Literals(["found", "read"]),
  applications: Schema.Array(Schema.Int),
  asksSteps: Schema.optionalKey(Schema.Literal(true)),
});
