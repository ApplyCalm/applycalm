// The person's CVs as the main process lists them for the CVs page (PRD, Screens).
import { Schema } from "effect";
import { PrintableCvSchema } from "./cv-sheet.ts";

const CvRowSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  language: Schema.String,
  title: Schema.String,
  /** When an application last used it, or null before any did. */
  lastUsedAt: Schema.NullOr(Schema.String),
  /** The profile entries it shows, in its order. */
  entries: Schema.Array(
    Schema.Struct({ id: Schema.String, name: Schema.String, org: Schema.String }),
  ),
  /** What it prints, from the profile it is built on, in its own language. */
  printable: PrintableCvSchema,
});
export type CvRow = typeof CvRowSchema.Type;

/** Every CV, the one used last first, then those never used, the last changed first. */
export const parseCvRows = Schema.decodeUnknownSync(Schema.Array(CvRowSchema));
