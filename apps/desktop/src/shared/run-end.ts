// The end of a run as its page gets it, for a reason this build knows.
import { AgentStep, RunEndReason } from "@applycalm/core/run-events";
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
  /** For `cliFailed`: where the tool stopped, where the run kept it. */
  step: Schema.optionalKey(AgentStep),
  at: Schema.String,
});

/** What is left to go on with after the last turn, which the feed offers Continue for. */
export const leftFields = {
  /**
   * Whether the due turn never started before the app last closed or the application left the line,
   * so the feed offers Continue.
   */
  leftOver: Schema.Boolean,
  /** Whether the last turn ended by itself with nothing for the person to answer (page-waits.ts). */
  askedNothing: Schema.optionalKey(Schema.Literal(true)),
};
