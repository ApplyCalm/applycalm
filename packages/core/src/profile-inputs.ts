// What the forms of My profile send, on the computer's page and on a phone (rule 26).
import { Schema } from "effect";
import { LINE_MAX, LINES_MAX } from "./preferences.ts";

/** Bounds on what a form may send, so a caller that misbehaves cannot fill the disk. */
const Line = Schema.String.check(Schema.isMaxLength(LINE_MAX));
/** Something the person has to name, and not with blanks alone. */
const Named = Line.check(Schema.isPattern(/\S/));
const Lines = Schema.Array(Line).check(Schema.isMaxLength(LINES_MAX));
/** A year in Latin digits. The form turns Arabic digits into these before it sends. */
const Year = Schema.String.check(Schema.isPattern(/^\d{4}$/));
/** A job's own lines: an import keeps up to 30 of 1,000 characters on it (tools/import.ts). */
export const WORK_TEXT_MAX = 30 * 1000 + 29;
/** An import keeps as many lines on an entry, so its form saves an entry an import wrote. */
export const ENTRY_TEXT_MAX = WORK_TEXT_MAX;
/** A row's id, as a form holds it. */
export const RowIdSchema = Schema.String.check(Schema.isPattern(/^\d{1,15}$/));

/** The contact facts form, with an empty text for a fact the person left out. */
export const ContactInputSchema = Schema.Struct({
  name: Named,
  headline: Line,
  email: Line,
  phone: Line,
  place: Line,
  notice: Line,
  links: Lines,
  rightToWork: Lines,
  languages: Lines,
});
export type ContactInput = typeof ContactInputSchema.Type;

const jobFields = {
  company: Named,
  role: Named,
  /** No year: the person works there now. */
  to: Schema.NullOr(Year),
};

/** A new job, with the year it started. */
export const NewJobSchema = Schema.Struct({ jobId: Schema.Null, from: Year, ...jobFields });
/** The job to change, which an import may have left undated. */
export const EditedJobSchema = Schema.Struct({
  jobId: RowIdSchema,
  from: Schema.NullOr(Year),
  ...jobFields,
});
export const JobInputSchema = Schema.Union([NewJobSchema, EditedJobSchema]);
export type JobInput = typeof JobInputSchema.Type;

const entryFields = {
  name: Named,
  text: Schema.String.check(Schema.isMaxLength(ENTRY_TEXT_MAX)),
  skills: Lines,
  useInCvs: Schema.Boolean,
  /**
   * The CVs the person was told will stop showing the entry, when the form keeps it out of CVs, by the
   * names they read. Left out, they were told of none.
   */
  losing: Schema.optionalKey(
    Schema.Array(Schema.Struct({ id: RowIdSchema, name: Line })).check(Schema.isMaxLength(500)),
  ),
};

/** A new entry, which always has its job. */
export const NewEntrySchema = Schema.Struct({
  jobId: RowIdSchema,
  entryId: Schema.Null,
  ...entryFields,
});
/** The entry to change. One an import saved may have no job. */
export const EditedEntrySchema = Schema.Struct({
  jobId: Schema.NullOr(RowIdSchema),
  entryId: RowIdSchema,
  ...entryFields,
});
export const EntryInputSchema = Schema.Union([NewEntrySchema, EditedEntrySchema]);
export type EntryInput = typeof EntryInputSchema.Type;

/** The lines and skills kept on a job itself, which the job's own row edits. */
export const JobWorkInputSchema = Schema.Struct({
  jobId: RowIdSchema,
  text: Schema.String.check(Schema.isMaxLength(WORK_TEXT_MAX)),
  skills: Lines,
});
export type JobWorkInput = typeof JobWorkInputSchema.Type;

export const StudyInputSchema = Schema.Struct({
  /** The study to change, or null for a new one. */
  studyId: Schema.NullOr(RowIdSchema),
  what: Named,
  where: Named,
  from: Schema.NullOr(Year),
  to: Schema.NullOr(Year),
});
export type StudyInput = typeof StudyInputSchema.Type;

export const CertificationInputSchema = Schema.Struct({
  /** The certification to change, or null for a new one. */
  certificationId: Schema.NullOr(RowIdSchema),
  name: Named,
  issuer: Line,
  year: Schema.NullOr(Year),
});
export type CertificationInput = typeof CertificationInputSchema.Type;
