// The tailored CV as the CV changes card shows it, which an approval also keeps with its files.
import { Schema } from "effect";

/** A line of the tailored CV's card, with the change that wrote or removed it, if one did. */
const CardLineSchema = Schema.Struct({
  /** The line as the change leaves it, or the line that goes when the change removes it. */
  text: Schema.String,
  /** The line a rewriting change replaced. */
  was: Schema.optionalKey(Schema.String),
  change: Schema.optionalKey(
    Schema.Struct({
      /** None in a card an approval saved before 2026-12-08, whose changes removed no line. */
      kind: Schema.optionalKey(Schema.Literals(["added", "removed", "rewritten"])),
      /** The change's place in the tailoring's list, by which the person keeps it. */
      index: Schema.Int,
      /** The names of the profile entries the change draws on. */
      sources: Schema.Array(Schema.String),
    }),
  ),
});

/** The tailored CV's card: the CV as it prints, each change on its line (ARCHITECTURE §7). */
export const TailoredCvSchema = Schema.Struct({
  language: Schema.String,
  name: Schema.String,
  headline: Schema.String,
  sections: Schema.Array(
    Schema.Struct({ heading: Schema.String, lines: Schema.Array(CardLineSchema) }),
  ),
});
export type TailoredCv = typeof TailoredCvSchema.Type;
