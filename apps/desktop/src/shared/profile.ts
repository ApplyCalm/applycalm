// What My profile shows, and what its forms send to the main process (rule 26).
import { Schema } from "effect";

/** Bounds on what the page may send, so a page that misbehaves cannot fill the disk. */
const Line = Schema.String.check(Schema.isMaxLength(200));
const Named = Line.check(Schema.isNonEmpty());
const Lines = Schema.Array(Line).check(Schema.isMaxLength(50));
/** A year in Latin digits. The form turns Arabic digits into these before it sends. */
const Year = Schema.String.check(Schema.isPattern(/^\d{4}$/));
/** The most an entry's text may hold, which the form checks before it sends. */
export const ENTRY_TEXT_MAX = 4000;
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
  entries: Schema.Array(EntryViewSchema),
});
export type Job = typeof JobViewSchema.Type;

export const StudySchema = Schema.Struct({
  what: Schema.String,
  where: Schema.String,
  from: Schema.Number,
  to: Schema.Number,
});
export type Study = typeof StudySchema.Type;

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
  jobs: Schema.Array(JobViewSchema),
  studies: Schema.Array(StudySchema),
  skills: Schema.Array(Schema.String),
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

export const JobInputSchema = Schema.Struct({
  company: Named,
  role: Named,
  from: Year,
  /** No year: the person works there now. */
  to: Schema.NullOr(Year),
});
export type JobInput = typeof JobInputSchema.Type;

export const EntryInputSchema = Schema.Struct({
  jobId: Id,
  /** The entry to change, or null for a new one under the job. */
  entryId: Schema.NullOr(Id),
  name: Named,
  text: Schema.String.check(Schema.isMaxLength(ENTRY_TEXT_MAX)),
  skills: Lines,
  useInCvs: Schema.Boolean,
});
export type EntryInput = typeof EntryInputSchema.Type;

export const parseProfileView = Schema.decodeUnknownSync(ProfileViewSchema);
export const parseJobId = Schema.decodeUnknownSync(Id);
