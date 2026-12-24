// The end of a run as its page gets it, for a reason this build knows.
import { RunEndReason } from "@applycalm/core/run-events";
import { Schema } from "effect";

export const RunEndSchema = Schema.Struct({
  kind: Schema.Literal("ended"),
  reason: RunEndReason,
  said: Schema.optionalKey(Schema.String),
  sentForm: Schema.optionalKey(Schema.Literal(true)),
  /** The person's Force stop ended it. */
  forced: Schema.optionalKey(Schema.Literal(true)),
  /** The app closed on this turn, with the tab the agent's or the person's. */
  cutOff: Schema.optionalKey(Schema.Literals(["agent", "person"])),
  /** When the usage limit it reached resets, where the tool said it. */
  resetsAt: Schema.optionalKey(Schema.String),
  at: Schema.String,
});
