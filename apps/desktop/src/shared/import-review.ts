// What the page shows of the agent's proposal, set beside My profile by the main process, which and
// not the agent finds where the files differ and what My profile holds (ARCHITECTURE §7, step 1).
import { Schema } from "effect";

/** A file the import keeps as a CV, with the name and title the agent read from it. */
export const ReviewCvSchema = Schema.Struct({
  file: Schema.String,
  language: Schema.String,
  name: Schema.String,
  title: Schema.String,
});

/** A contact fact the files, or the files and My profile, give differently. */
export const ContactChoiceSchema = Schema.Struct({
  field: Schema.Literals(["fullName", "email", "phone", "location"]),
  choices: Schema.Array(Schema.String),
});
export type ContactChoice = typeof ContactChoiceSchema.Type;

/** An entry My profile does not hold yet, by the agent's id for it. */
export const ReviewEntrySchema = Schema.Struct({
  id: Schema.String,
  type: Schema.Literals(["role", "project", "education", "certification", "achievement"]),
  title: Schema.String,
  text: Schema.String,
  skills: Schema.Array(Schema.String),
  files: Schema.Array(Schema.String),
});
export type ReviewEntry = typeof ReviewEntrySchema.Type;

/** The entries found at one organisation, under the job held there when the files name one. */
export const ReviewGroupSchema = Schema.Struct({
  org: Schema.String,
  /** The job's title, or empty when the files name no job at this organisation. */
  role: Schema.String,
  from: Schema.NullOr(Schema.String),
  to: Schema.NullOr(Schema.String),
  /** Whether My profile already has the job, so its new entries join it. */
  known: Schema.Boolean,
  entries: Schema.Array(ReviewEntrySchema),
});
export type ReviewGroup = typeof ReviewGroupSchema.Type;

export const ImportReviewSchema = Schema.Struct({
  cvs: Schema.Array(ReviewCvSchema),
  contact: Schema.Array(ContactChoiceSchema),
  groups: Schema.Array(ReviewGroupSchema),
  /** Skills the new entries name that no entry of My profile names. */
  newSkills: Schema.Array(Schema.String),
});
export type ImportReview = typeof ImportReviewSchema.Type;
