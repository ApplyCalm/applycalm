// What My profile shows, and what the set-up sends to the main process (rule 26). What the forms of
// My profile send is in core's profile-inputs.ts, as a phone sends it too.
import { Preferences } from "@applycalm/core/preferences";
import { ProfileChange } from "@applycalm/core/phone-link/profile";
import { Schema } from "effect";

/** Bounds on what the set-up may send, as profile-inputs.ts in core has them for the forms. */
const Line = Schema.String.check(Schema.isMaxLength(200));
const Named = Line.check(Schema.isNonEmpty());
const Lines = Schema.Array(Line).check(Schema.isMaxLength(50));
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

/** The marks of what the page shows (core's profile-seen.ts). A form names the one it was opened on. */
const ProfileMarksSchema = Schema.Struct({
  contact: Schema.String,
  preferences: Schema.String,
  /** Of both, which the set-up shows together. */
  setup: Schema.String,
  /** Of each row by its id: the row itself, and all that its removal takes. */
  rows: Schema.Record(Schema.String, Schema.Struct({ row: Schema.String, removal: Schema.String })),
});
export type ProfileMarks = typeof ProfileMarksSchema.Type;
const MarkedProfileSchema = Schema.Struct({
  ...ProfileViewSchema.fields,
  marks: ProfileMarksSchema,
});
export type MarkedProfile = typeof MarkedProfileSchema.Type;
/** What a form sends with its input: the mark of what it was opened on, or none for a new row. */
export type Marked<Input> = Input & { readonly mark?: string };

/** The facts the set-up's Preferences show. The profile keeps every other one as it is. */
export const SetupFactsSchema = Schema.Struct({
  /** Asked for only while there is no profile. */
  name: Schema.optionalKey(Named),
  place: Line,
  notice: Line,
  rightToWork: Lines,
  languages: Lines,
  preferences: Preferences,
});
export type SetupFacts = typeof SetupFactsSchema.Type;

export const parseMarkedProfile = Schema.decodeUnknownSync(MarkedProfileSchema);
export const parseProfileChange = Schema.decodeUnknownSync(ProfileChange);
