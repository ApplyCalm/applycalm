// What Read my CVs and Save came to on the page of a CV import (ARCHITECTURE §7, step 1). What the
// review shows and what Save sends are core's import-review.ts, which the phone app reads too.
import { ImportReviewSchema } from "@applycalm/core/import-review";
import { AgentStep } from "@applycalm/core/run-events";
import { Schema } from "effect";
import { RefusedReasonSchema } from "./import.ts";
import { AgentSchema } from "./settings.ts";

/** What Read my CVs came to when there is nothing to review. */
export const FindAnswerSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("nothing") }),
  /** Codex would not run, and why. */
  Schema.Struct({
    kind: Schema.Literal("refused"),
    reason: RefusedReasonSchema,
    /** For `usageLimit`: when the limit resets, where the tool said. */
    resetsAt: Schema.optionalKey(Schema.String),
    /** For `cliFailed`: where the provider's own tool stopped. */
    step: Schema.optionalKey(AgentStep),
  }),
  /**
   * The person's Codex sends runs to another provider, named here, which they have not confirmed.
   * `eachTime` says ApplyCalm cannot tell its address, so it asks before every run.
   */
  Schema.Struct({
    kind: Schema.Literal("provider"),
    provider: Schema.String,
    eachTime: Schema.optionalKey(Schema.Literal(true)),
  }),
  /**
   * The page named another agent than new applications start with, or the person picked another
   * before the run could start, so nothing was sent.
   */
  Schema.Struct({ kind: Schema.Literal("agentChanged"), now: AgentSchema }),
]);
export type FindAnswer = typeof FindAnswerSchema.Type;

/** What Read my CVs came to. The page reads it with the rest of the import (import-state.ts). */
export const FindResultSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("found"), review: ImportReviewSchema }),
  FindAnswerSchema,
  /** The person pressed Stop, and the run kept nothing. */
  Schema.Struct({ kind: Schema.Literal("cancelled") }),
]);
export type FindResult = typeof FindResultSchema.Type;
export const parseFindResult = Schema.decodeUnknownSync(FindResultSchema);

/** What a Save kept, and what comes next. */
export const SavedSchema = Schema.Struct({
  kind: Schema.Literal("saved"),
  /** The new CVs, in the files' order. */
  cvs: Schema.Array(Schema.Int),
  /** The names of the import's files that no CV was made from. */
  leftOut: Schema.Array(Schema.String),
  /** The application that waited for a CV, while it is still at work. */
  application: Schema.optionalKey(Schema.Int),
  /** The search of Find jobs the CV was added from, or null for the start of Find jobs. */
  find: Schema.optionalKey(Schema.NullOr(Schema.Int)),
  /** The CV is built with the agent, which goes on with it. */
  build: Schema.optionalKey(Schema.Literal(true)),
  /** A phone saved it, with what was changed there. */
  phone: Schema.optionalKey(Schema.Literal(true)),
});
export type Saved = typeof SavedSchema.Type;

/** What Save came to: saved, with what comes next, refused (nothing to save, or a choice the review did not offer). */
export const SaveResultSchema = Schema.Union([
  SavedSchema,
  Schema.Struct({ kind: Schema.Literal("refused") }),
  /** No file and no profile gives the person's name, which every CV starts with. */
  Schema.Struct({ kind: Schema.Literal("noName") }),
]);
export type SaveResult = typeof SaveResultSchema.Type;
export const parseSaveResult = Schema.decodeUnknownSync(SaveResultSchema);
