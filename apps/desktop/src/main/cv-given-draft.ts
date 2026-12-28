// What the CV import keeps over a restart of the page or the answers of a CV built with the agent
// (ARCHITECTURE §7, step 1).
import { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { Schema } from "effect";
import { GivenNotesSchema, GivenTextSchema } from "./cv-given.ts";

export const GivenDraftSchema = Schema.Struct({
  given: GivenTextSchema,
  /** What the agent found, once the review waits. */
  found: Schema.optionalKey(
    Schema.Struct({
      proposal: ImportProposal,
      notes: GivenNotesSchema,
      /** Each field of the review the person changed, by its name. */
      values: Schema.Record(Schema.String, Schema.String),
    }),
  ),
});
export type GivenDraft = typeof GivenDraftSchema.Type;
