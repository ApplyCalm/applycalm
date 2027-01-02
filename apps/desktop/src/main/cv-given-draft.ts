// What the CV import keeps over a restart of the page or the answers of a CV built with the agent
// (ARCHITECTURE §7, step 1).
import { ProposedCv, ProposedEntry } from "@applycalm/harness-bridge/tools/import";
import { Schema } from "effect";
import { IMPORT_ENTRIES_MAX } from "@applycalm/core/import-review";
import { GivenNotesSchema, GivenTextSchema } from "./cv-given.ts";

const upTo = <S extends Schema.Top>(item: S) =>
  Schema.Array(item).check(Schema.isMaxLength(IMPORT_ENTRIES_MAX));

/** What the agent gave, with the entries `foundIn` added to it, so past the limit of its tool. */
const FoundProposal = Schema.Struct({
  cvs: Schema.Array(
    Schema.Struct({ ...ProposedCv.fields, entryIds: upTo(ProposedEntry.fields.id) }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(10)),
  entries: upTo(ProposedEntry),
});

export const GivenDraftSchema = Schema.Struct({
  given: GivenTextSchema,
  /** What the agent found, once the review waits. */
  found: Schema.optionalKey(
    Schema.Struct({
      proposal: FoundProposal,
      notes: GivenNotesSchema,
      /** Each field of the review the person changed, by its name. */
      values: Schema.Record(Schema.String, Schema.String),
    }),
  ),
});
export type GivenDraft = typeof GivenDraftSchema.Type;
