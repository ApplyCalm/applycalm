// What Settings shows of an organisation's file (managed-policy.ts of the main process).
import { Schema } from "effect";

const PolicyShownSchema = Schema.Struct({
  organization: Schema.String,
  sites: Schema.Array(Schema.String),
  /** The file names a page for help. The app opens it, so the page never holds its address. */
  help: Schema.Boolean,
});
export type PolicyShown = typeof PolicyShownSchema.Type;
/** Null without such a file, as for almost everyone. */
export const parsePolicyShown = Schema.decodeUnknownSync(Schema.NullOr(PolicyShownSchema));
