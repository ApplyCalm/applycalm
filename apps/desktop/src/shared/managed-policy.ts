// What Settings shows of an organisation's file (managed-policy.ts of the main process).
import { Schema } from "effect";

/** The names of the playbooks the app ships, by what the organisation's list makes of each. */
const GuidesShownSchema = Schema.Struct({
  used: Schema.Array(Schema.String),
  /** Reviewed, with another text than this version ships, so the AI does not read them. */
  changed: Schema.Array(Schema.String),
  off: Schema.Array(Schema.String),
});
export type GuidesShown = typeof GuidesShownSchema.Type;

const PolicyShownSchema = Schema.Struct({
  organization: Schema.String,
  sites: Schema.Array(Schema.String),
  /** Null where the file lists no playbooks, so the AI reads all of them. */
  guides: Schema.NullOr(GuidesShownSchema),
  /** The file names a page for help. The app opens it, so the page never holds its address. */
  help: Schema.Boolean,
});
export type PolicyShown = typeof PolicyShownSchema.Type;
/** Null without such a file, as for almost everyone. */
export const parsePolicyShown = Schema.decodeUnknownSync(Schema.NullOr(PolicyShownSchema));
