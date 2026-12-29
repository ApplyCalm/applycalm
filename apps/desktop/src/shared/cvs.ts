// The person's CVs as the main process lists them for the CVs page (PRD, Screens).
import { CV_NAME_MAX, CV_SUMMARY_MAX, CV_TITLE_MAX } from "@applycalm/core/phone-link/cvs";
import { CV_TEMPLATES } from "@applycalm/resume-engine/templates";
import { Schema } from "effect";
import { CV_ENTRIES_MAX, CV_SKILLS_MAX, PrintableCvSchema } from "./cv-sheet.ts";

/**
 * The person's own file of a CV, by the name they gave it. `goes` says that employers get it as the
 * CV stands now, and not ApplyCalm's own PDF.
 */
export const OwnFileSchema = Schema.Struct({
  name: Schema.String,
  hasText: Schema.Boolean,
  goes: Schema.Boolean,
});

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
  /** The file the person added it from, or null when ApplyCalm has none. */
  original: Schema.NullOr(OwnFileSchema),
});
export type CvRow = typeof CvRowSchema.Type;

const Text = (max: number) => Schema.String.check(Schema.isMaxLength(max));
const Id = Text(20).check(Schema.isPattern(/^\d+$/));

const Template = Schema.Literals(CV_TEMPLATES);

/** Names the CV as the form or the phone showed it (core's cv-seen.ts). */
export const CvMarkSchema = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/));

/** What the person saves on a CV's form. */
export const CvEditInputSchema = Schema.Struct({
  id: Id,
  name: Text(CV_NAME_MAX).check(Schema.isPattern(/\S/)),
  /** A language's code, or the words an import kept for one. */
  language: Text(35).check(Schema.isNonEmpty()),
  title: Text(CV_TITLE_MAX),
  summary: Text(CV_SUMMARY_MAX),
  /** The profile entries it shows, in its order. */
  entries: Schema.Array(Id).check(Schema.isMaxLength(CV_ENTRIES_MAX)),
  /** The person's own order of its skills, or empty while they follow its entries. */
  skillOrder: Schema.Array(Text(200)).check(Schema.isMaxLength(CV_SKILLS_MAX)),
  template: Template,
  /** The CV they opened. A save over another one changes nothing. */
  mark: CvMarkSchema,
});
export type CvEditInput = typeof CvEditInputSchema.Type;

/** What a save came to: done, or nothing, as the CV is another than the form was opened on, or gone. */
const CvSavedSchema = Schema.Literals(["done", "changedSince", "gone"]);
export type CvSaved = typeof CvSavedSchema.Type;
export const parseCvSaved = Schema.decodeUnknownSync(CvSavedSchema);

/** The template the person chose for one CV on the CVs page. */
export const CvTemplateInputSchema = Schema.Struct({ id: Id, template: Template });
export type CvTemplateInput = typeof CvTemplateInputSchema.Type;

/** A saved CV, by its id. */
export const CvIdSchema = Id;

/** Whether employers get the person's own file of a CV, or ApplyCalm's PDF of it. */
export const CvSentInputSchema = Schema.Struct({ id: Id, own: Schema.Boolean });

/** What adding a file to a CV came to: added, the box closed, or why the file was turned away. */
const OwnFileAddedSchema = Schema.Literals(["added", "closed", "notCv", "tooBig", "unopened"]);
export type OwnFileAdded = typeof OwnFileAddedSchema.Type;
export const parseOwnFileAdded = Schema.decodeUnknownSync(OwnFileAddedSchema);

/** The channels of `CvChoiceCalls`. */
export const CV_CHOICE_CHANNELS = {
  chooseCvTemplate: "cvs:template",
  addCvOwnFile: "cvs:add-own-file",
  chooseCvSent: "cvs:sent",
  showCvOwnFile: "cvs:show-own-file",
  removeCv: "cvs:remove",
} satisfies Record<string, string>;

/** The bridge's calls for one CV on its page: its template, the file employers get, its removal. */
export interface CvChoiceCalls {
  /** Saves the template one CV prints in from now on. */
  readonly chooseCvTemplate: (input: CvTemplateInput) => Promise<void>;
  /** Asks for the person's own file of the CV with this id in the system's box, and keeps it. */
  readonly addCvOwnFile: (id: string) => Promise<OwnFileAdded>;
  /** Chooses whether employers get the person's own file of a CV or ApplyCalm's PDF of it. */
  readonly chooseCvSent: (input: typeof CvSentInputSchema.Type) => Promise<void>;
  /** Shows the person's own file of the CV with this id in the system's file manager. */
  readonly showCvOwnFile: (id: string) => Promise<void>;
  /** Removes the CV with this id. An application that uses it keeps it (core's remove-cv.ts). */
  readonly removeCv: (id: string) => Promise<void>;
}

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
