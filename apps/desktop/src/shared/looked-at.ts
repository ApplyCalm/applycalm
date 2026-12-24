// The agent looked at the person's other applications, as the feed tells it (ARCHITECTURE §3.6).
import { Schema } from "effect";

/** One it found or read, by the company and role its job names, or null where none was read yet. */
export const LookedApplication = Schema.Struct({
  id: Schema.Int,
  company: Schema.NullOr(Schema.String),
  role: Schema.NullOr(Schema.String),
});
export type LookedApplication = typeof LookedApplication.Type;

export const LookedAtSchema = Schema.Struct({
  kind: Schema.Literal("lookedAt"),
  /** Whether its list or a search named them, or the agent read their answers too. */
  how: Schema.Literals(["found", "read"]),
  applications: Schema.Array(Schema.Int),
  /** Those of them the person still has. The rest are gone since. */
  named: Schema.Array(LookedApplication),
  /** Each step in the page asks the person from here until the turn ends. */
  asksSteps: Schema.optionalKey(Schema.Literal(true)),
  at: Schema.String,
});
export type LookedAt = typeof LookedAtSchema.Type;
