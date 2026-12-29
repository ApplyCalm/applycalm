import { Schema } from "effect";

/** What opening a drafted email in the person's mail app put on the clipboard. */
export const OpenEmailResultSchema = Schema.Struct({
  /** The text was too long for the address that opens the mail app. */
  bodyCopied: Schema.Boolean,
  /** So was the subject, which stands over the text there. */
  subjectCopied: Schema.optionalKey(Schema.Literal(true)),
});
export type OpenEmailResult = typeof OpenEmailResultSchema.Type;
