// What My profile shows, and what its forms send to the main process (rule 26).
import { Preferences } from "@applycalm/core/preferences";
import { Schema } from "effect";

/** Bounds on what the page may send, so a page that misbehaves cannot fill the disk. */
const Line = Schema.String.check(Schema.isMaxLength(200));
const Named = Line.check(Schema.isNonEmpty());
const Lines = Schema.Array(Line).check(Schema.isMaxLength(50));
/** A year in Latin digits. The form turns Arabic digits into these before it sends. */
const Year = Schema.String.check(Schema.isPattern(/^\d{4}$/));
/** A job's own lines: an import keeps up to 30 of 1,000 characters on it (tools/import.ts). */
export const WORK_TEXT_MAX = 30 * 1000 + 29;
/** An import keeps as many lines on an entry, so its form saves an entry an import wrote. */
export const ENTRY_TEXT_MAX = WORK_TEXT_MAX;
/** A row's id, as the page holds it. */
const Id = Schema.String.check(Schema.isPattern(/^\d{1,15}$/));

export const EntryViewSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  text: Schema.String,
  skills: Schema.Array(Schema.String),
  useInCvs: Schema.Boolean,
});
export type Entry = typeof EntryViewSchema.Type;

export const JobViewSchema = Schema.Struct({
  id: Schema.String,
  company: Schema.String,
  role: Schema.String,
  /** The year the job started. A role saved without one, such as from an import, has none. */
  from: Schema.optionalKey(Schema.Number),
  /** The year the job ended. A job the person still holds has none. */
  to: Schema.optionalKey(Schema.Number),
  /** The lines and skills an import kept on the job itself. A job with neither has none. */
  work: Schema.optionalKey(
    Schema.Struct({ text: Schema.String, skills: Schema.Array(Schema.String) }),
  ),
  entries: Schema.Array(EntryViewSchema),
});
export type Job = typeof JobViewSchema.Type;

/** An entry an import saved at a company with no job on the profile. */
export const OtherEntrySchema = Schema.Struct({
  ...EntryViewSchema.fields,
  company: Schema.String,
});
export type OtherEntry = typeof OtherEntrySchema.Type;

/** A study. One an import saved may lack either year. */
export const StudySchema = Schema.Struct({
  id: Schema.String,
  what: Schema.String,
  where: Schema.String,
  from: Schema.optionalKey(Schema.Number),
  to: Schema.optionalKey(Schema.Number),
});
export type Study = typeof StudySchema.Type;

/** A certification, with the one year a CV prints for it. */
export const CertificationSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  issuer: Schema.String,
  year: Schema.optionalKey(Schema.Number),
});
export type Certification = typeof CertificationSchema.Type;

/**
 * A CV and the rows of the profile it shows, so a removal, or an entry kept out of CVs, can name
 * the CVs that lose a row.
 */
export const CvUseSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  rows: Schema.Array(Schema.String),
});
export type CvUse = typeof CvUseSchema.Type;

/** How to reach the person and what an application asks about them, each left out until known. */
export const ContactSchema = Schema.Struct({
  name: Schema.String,
  headline: Schema.optionalKey(Schema.String),
  email: Schema.optionalKey(Schema.String),
  phone: Schema.optionalKey(Schema.String),
  place: Schema.optionalKey(Schema.String),
  notice: Schema.optionalKey(Schema.String),
  links: Schema.Array(Schema.String),
  /** One line for each country, in the person's words. */
  rightToWork: Schema.Array(Schema.String),
  languages: Schema.Array(Schema.String),
});
export type Contact = typeof ContactSchema.Type;

/** The person's profile: the verified source of every line of every CV (PRD, Screens). */
export const ProfileViewSchema = Schema.Struct({
  /** Left out until the person saves their contact facts. */
  contact: Schema.optionalKey(ContactSchema),
  /** What the person looks for, left out until they give any of it. */
  preferences: Schema.optionalKey(Preferences),
  jobs: Schema.Array(JobViewSchema),
  others: Schema.Array(OtherEntrySchema),
  studies: Schema.Array(StudySchema),
  certifications: Schema.Array(CertificationSchema),
  skills: Schema.Array(Schema.String),
  cvs: Schema.Array(CvUseSchema),
});
export type Profile = typeof ProfileViewSchema.Type;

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

/** The facts the set-up's Preferences show. The profile keeps every other one as it is. */
export const SetupFactsSchema = Schema.Struct({
  /** Asked for only while there is no profile. */
  name: Schema.optionalKey(Named),
  place: Line,
  notice: Line,
  rightToWork: Lines,
  languages: Lines,
});
export type SetupFacts = typeof SetupFactsSchema.Type;

const jobFields = {
  company: Named,
  role: Named,
  /** No year: the person works there now. */
  to: Schema.NullOr(Year),
};

/** A new job, with the year it started, or the job to change, which an import may have left undated. */
export const JobInputSchema = Schema.Union([
  Schema.Struct({ jobId: Schema.Null, from: Year, ...jobFields }),
  Schema.Struct({ jobId: Id, from: Schema.NullOr(Year), ...jobFields }),
]);
export type JobInput = typeof JobInputSchema.Type;

const entryFields = {
  name: Named,
  text: Schema.String.check(Schema.isMaxLength(ENTRY_TEXT_MAX)),
  skills: Lines,
  useInCvs: Schema.Boolean,
  /**
   * The CVs the person was told will stop showing the entry, when the form keeps it out of CVs.
   * Left out, they were told of none.
   */
  losing: Schema.optionalKey(Schema.Array(Id).check(Schema.isMaxLength(500))),
};

/**
 * An entry the form saves: a new one under its job, or the one it changes. Only an entry an
 * import saved has no job, and it can be changed but not added.
 */
export const EntryInputSchema = Schema.Union([
  Schema.Struct({ jobId: Id, entryId: Schema.NullOr(Id), ...entryFields }),
  Schema.Struct({ jobId: Schema.Null, entryId: Id, ...entryFields }),
]);
export type EntryInput = typeof EntryInputSchema.Type;

/** The lines and skills kept on a job itself, which the job's own row edits. */
export const JobWorkInputSchema = Schema.Struct({
  jobId: Id,
  text: Schema.String.check(Schema.isMaxLength(WORK_TEXT_MAX)),
  skills: Lines,
});
export type JobWorkInput = typeof JobWorkInputSchema.Type;

export const StudyInputSchema = Schema.Struct({
  /** The study to change, or null for a new one. */
  studyId: Schema.NullOr(Id),
  what: Named,
  where: Named,
  from: Schema.NullOr(Year),
  to: Schema.NullOr(Year),
});
export type StudyInput = typeof StudyInputSchema.Type;

export const CertificationInputSchema = Schema.Struct({
  /** The certification to change, or null for a new one. */
  certificationId: Schema.NullOr(Id),
  name: Named,
  issuer: Line,
  year: Schema.NullOr(Year),
});
export type CertificationInput = typeof CertificationInputSchema.Type;

/** The row of the profile to remove. A job's entries go with it, as the owner chose on 2026-12-02. */
export const RemoveInputSchema = Id;

export const parseProfileView = Schema.decodeUnknownSync(ProfileViewSchema);
export const parseJobId = Schema.decodeUnknownSync(Id);
