import { Schema } from "effect";

/** The application began as a fork of another, whose job, CV and answers it holds (forks.ts). */
export const ForkedEvent = Schema.Struct({
  kind: Schema.Literal("forked"),
  /** An agent found or suggested the job, so the person never chose its page. */
  found: Schema.optionalKey(Schema.Literal(true)),
  at: Schema.String,
});
