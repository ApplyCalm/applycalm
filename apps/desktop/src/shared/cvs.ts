// The person's CVs as the main process lists them for the CVs page (PRD, Screens).
import { CV_TEMPLATES } from "@applycalm/resume-engine/templates";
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

/** What a CV says of itself, bounded as a CV import bounds it, so any saved CV fits. */
export const CV_NAME_MAX = 100;
export const CV_TITLE_MAX = 200;
export const CV_SUMMARY_MAX = 2000;
const Text = (max: number) => Schema.String.check(Schema.isMaxLength(max));
const Id = Text(20).check(Schema.isPattern(/^\d+$/));

const Template = Schema.Literals(CV_TEMPLATES);

/** What the person saves on a CV's form. */
export const CvEditInputSchema = Schema.Struct({
  id: Id,
  name: Text(CV_NAME_MAX).check(Schema.isPattern(/\S/)),
  /** A language's code, or the words an import kept for one. */
  language: Text(35).check(Schema.isNonEmpty()),
  title: Text(CV_TITLE_MAX),
  summary: Text(CV_SUMMARY_MAX),
  /** The profile entries it shows, in its order. */
  entries: Schema.Array(Id).check(Schema.isMaxLength(500)),
  /** The person's own order of its skills, or empty while they follow its entries. */
  skillOrder: Schema.Array(Text(200)).check(Schema.isMaxLength(1000)),
  template: Template,
});
export type CvEditInput = typeof CvEditInputSchema.Type;

/** The template the person chose for one CV on the CVs page. */
export const CvTemplateInputSchema = Schema.Struct({ id: Id, template: Template });
export type CvTemplateInput = typeof CvTemplateInputSchema.Type;

/** A CV as its form opens, with every entry of My profile a CV may show. */
const CvToEditSchema = Schema.Struct({
  ...CvEditInputSchema.fields,
  /** What it prints as it is saved, which the form's templates show. */
  printable: PrintableCvSchema,
  choices: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      org: Schema.String,
      skills: Schema.Array(Schema.String),
    }),
  ),
});
export type CvToEdit = typeof CvToEditSchema.Type;
export type CvEntryChoice = CvToEdit["choices"][number];
/** Null for a CV that is not there. */
export const parseCvToEdit = Schema.decodeUnknownSync(Schema.NullOr(CvToEditSchema));

/** Every CV, the one used last first, then those never used, the last changed first. */
export const parseCvRows = Schema.decodeUnknownSync(Schema.Array(CvRowSchema));
