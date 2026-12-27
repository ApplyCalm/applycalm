// What the page shows of the agent's proposal, set beside My profile by the main process, which and
// not the agent finds where the files differ and what My profile holds (ARCHITECTURE §7, step 1).
import { Schema } from "effect";
import { RefusedReasonSchema } from "./import.ts";
import { AgentSchema } from "./settings.ts";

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

/** An entry My profile does not hold yet, by the agent's id for it. A new job's own details are one. */
export const ReviewEntrySchema = Schema.Struct({
  id: Schema.String,
  type: Schema.Literals(["role", "project", "education", "certification", "achievement"]),
  title: Schema.String,
  /** One line for each bullet, as My profile holds an entry's text. */
  text: Schema.String,
  skills: Schema.Array(Schema.String),
  files: Schema.Array(Schema.String),
});
export type ReviewEntry = typeof ReviewEntrySchema.Type;

/** One job and the new entries under it, or an organisation's entries that sit under no job. */
export const ReviewGroupSchema = Schema.Struct({
  org: Schema.String,
  /** The job's title, or empty for entries that sit under no job. */
  role: Schema.String,
  from: Schema.NullOr(Schema.String),
  to: Schema.NullOr(Schema.String),
  /** Whether My profile already holds the job, so the save adds no job, only its new entries. */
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
  /** No file and no profile gives the person's name, so the review asks for it. */
  nameMissing: Schema.Boolean,
});
export type ImportReview = typeof ImportReviewSchema.Type;

const Text = (max: number) => Schema.String.check(Schema.isMaxLength(max));

/** A ticked entry the person edited in the review, in their own words, by the agent's id for it. */
const EntryEditSchema = Schema.Struct({
  id: Text(64),
  /** Left as the job's own title for a new job's own lines, which have no name field. */
  title: Text(200),
  bullets: Schema.Array(Text(1000)).check(Schema.isMaxLength(30)),
  skills: Schema.Array(Text(100)).check(Schema.isMaxLength(50)),
});

/** What the person keeps of the review when they press Save: names, choices and ticked entries. */
export const ImportSaveSchema = Schema.Struct({
  cvs: Schema.Array(
    Schema.Struct({
      file: Text(255),
      name: Text(100).check(Schema.isNonEmpty()),
      title: Text(200),
    }),
  ).check(Schema.isMaxLength(10)),
  /** For each fact the files gave differently, the one the person chose. */
  contact: Schema.Struct({
    fullName: Schema.optionalKey(Text(200)),
    email: Schema.optionalKey(Text(320)),
    phone: Schema.optionalKey(Text(50)),
    location: Schema.optionalKey(Text(200)),
  }),
  /** The ids of the entries the person left ticked. */
  keep: Schema.Array(Text(64)).check(Schema.isMaxLength(500)),
  /** Left out when the person edited no entry. */
  edits: Schema.optionalKey(Schema.Array(EntryEditSchema).check(Schema.isMaxLength(500))),
});
export type ImportSave = typeof ImportSaveSchema.Type;

/** What Read my CVs came to, for the page. */
export const FindResultSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("found"), review: ImportReviewSchema }),
  Schema.Struct({ kind: Schema.Literal("nothing") }),
  /** Codex would not run, and why. */
  Schema.Struct({
    kind: Schema.Literal("refused"),
    reason: RefusedReasonSchema,
    /** For `usageLimit`: when the limit resets, where the tool said. */
    resetsAt: Schema.optionalKey(Schema.String),
  }),
  /**
   * The person's Codex sends runs to another provider, named here, which they have not confirmed.
   * `eachTime` says ApplyCalm cannot tell its address, so it asks before every run.
   */
  Schema.Struct({
    kind: Schema.Literal("provider"),
    provider: Schema.String,
    eachTime: Schema.optionalKey(Schema.Literal(true)),
  }),
  /** The page named another agent than new applications start with, so nothing was sent. */
  Schema.Struct({ kind: Schema.Literal("agentChanged"), now: AgentSchema }),
  /** The person pressed Stop, and the run kept nothing. */
  Schema.Struct({ kind: Schema.Literal("cancelled") }),
]);
export type FindResult = typeof FindResultSchema.Type;
export const parseFindResult = Schema.decodeUnknownSync(FindResultSchema);

/** What Save came to: saved, refused (nothing to save, or a choice the review did not offer). */
export const SaveResultSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("saved") }),
  Schema.Struct({ kind: Schema.Literal("refused") }),
  /** No file and no profile gives the person's name, which every CV starts with. */
  Schema.Struct({ kind: Schema.Literal("noName") }),
]);
export type SaveResult = typeof SaveResultSchema.Type;
export const parseSaveResult = Schema.decodeUnknownSync(SaveResultSchema);
