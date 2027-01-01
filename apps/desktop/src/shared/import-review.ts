// What the page shows of the agent's proposal, set beside My profile by the main process, which and
// not the agent finds where the files differ and what My profile holds (ARCHITECTURE §7, step 1).
import { AgentStep } from "@applycalm/core/run-events";
import { Schema } from "effect";
import { IMPORT_ENTRIES_MAX } from "./cv-sheet.ts";
import { CV_FILES_MAX, RefusedReasonSchema } from "./import.ts";
import { AgentSchema } from "./settings.ts";

/** A file the import keeps as a CV, with the name and title the agent read from it. */
export const ReviewCvSchema = Schema.Struct({
  file: Schema.String,
  language: Schema.String,
  name: Schema.String,
  title: Schema.String,
  /** For a CV built with the agent, the summary it gets. An import's shows on the CV's page. */
  summary: Schema.optionalKey(Schema.String),
});

/**
 * A contact fact the files, or the files and My profile, give differently. For a CV built with the
 * agent it is each new one, which an empty choice leaves out.
 */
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
  /** The entry's dates as Save writes them, for a CV built with the agent or beside `askedEnd`. */
  from: Schema.optionalKey(Schema.NullOr(Schema.String)),
  to: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /**
   * The end the agent gave where the page or the answers write none, or where it is before the
   * start, which the person settles.
   */
  askedEnd: Schema.optionalKey(Schema.String),
});
export type ReviewEntry = typeof ReviewEntrySchema.Type;

/** Whether `end` is before the start of `entry`, as far as both are written: 2021 is not before 2021-03. */
export const endsEarly = ({ from }: Pick<ReviewEntry, "from">, end: string): boolean =>
  from != null && end < from.slice(0, end.length);

/** One job and the new entries under it, or an organisation's entries that sit under no job. */
export const ReviewGroupSchema = Schema.Struct({
  org: Schema.String,
  /** The job's title, or empty for entries that sit under no job. */
  role: Schema.String,
  from: Schema.NullOr(Schema.String),
  to: Schema.NullOr(Schema.String),
  /** Whether My profile already holds the job, so the save adds no job, only its new entries. */
  known: Schema.Boolean,
  /** The person keeps the job out of their CVs, and so what a CV built with the agent adds to it. */
  keptOut: Schema.optionalKey(Schema.Boolean),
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
  /** For a CV built with the agent, what it gave that the page or the answers don't say. */
  unsaid: Schema.optionalKey(Schema.Array(Schema.String)),
});
export type ImportReview = typeof ImportReviewSchema.Type;

/**
 * The entries whose end the person has to give: those they keep, by id, and a job with an entry
 * kept under it. A job of files is saved in any case, with its title and dates alone.
 */
export const endsAsked = (
  { groups, unsaid }: ImportReview,
  keep: readonly string[],
): readonly ReviewEntry[] =>
  groups.flatMap(({ entries }) => {
    const saved = unsaid === undefined || entries.some(({ id }) => keep.includes(id));
    return entries.filter(
      ({ id, type, askedEnd }) =>
        askedEnd !== undefined && (keep.includes(id) || (type === "role" && saved)),
    );
  });

/** The longest texts Save takes, which the review tells the person of before it sends one. */
export const IMPORT_MAX = {
  cvName: 100,
  title: 200,
  fullName: 200,
  lines: 30,
  line: 1000,
  skills: 50,
  skill: 100,
} as const;

const Text = (max: number) => Schema.String.check(Schema.isMaxLength(max));

/** A ticked entry the person edited in the review, in their own words, by the agent's id for it. */
const EntryEditSchema = Schema.Struct({
  id: Text(64),
  /** Left as the job's own title for a new job's own lines, which have no name field. */
  title: Text(IMPORT_MAX.title),
  bullets: Schema.Array(Text(IMPORT_MAX.line)).check(Schema.isMaxLength(IMPORT_MAX.lines)),
  skills: Schema.Array(Text(IMPORT_MAX.skill)).check(Schema.isMaxLength(IMPORT_MAX.skills)),
});

const EndSchema = Schema.Union([
  Schema.Literals(["ended", "now"]),
  Schema.String.check(Schema.isPattern(/^\d{4}$/)),
]);

/** What the person keeps of the review when they press Save: names, choices and ticked entries. */
export const ImportSaveSchema = Schema.Struct({
  cvs: Schema.Array(
    Schema.Struct({
      file: Text(255),
      name: Text(IMPORT_MAX.cvName).check(Schema.isNonEmpty()),
      title: Text(IMPORT_MAX.title),
    }),
  ).check(Schema.isMaxLength(CV_FILES_MAX)),
  /** For each fact the files gave differently, the one the person chose. */
  contact: Schema.Struct({
    fullName: Schema.optionalKey(Text(IMPORT_MAX.fullName)),
    email: Schema.optionalKey(Text(320)),
    phone: Schema.optionalKey(Text(50)),
    location: Schema.optionalKey(Text(200)),
  }),
  /** The ids of the entries the person left ticked. */
  keep: Schema.Array(Text(64)).check(Schema.isMaxLength(IMPORT_ENTRIES_MAX)),
  /** Left out when the person edited no entry. */
  edits: Schema.optionalKey(
    Schema.Array(EntryEditSchema).check(Schema.isMaxLength(IMPORT_ENTRIES_MAX)),
  ),
  /** How each entry stands whose end was asked about: "ended" when the agent said, or "now", or a year. */
  ends: Schema.optionalKey(
    Schema.Array(Schema.Struct({ id: Text(64), end: EndSchema })).check(
      Schema.isMaxLength(IMPORT_ENTRIES_MAX),
    ),
  ),
});
export type ImportSave = typeof ImportSaveSchema.Type;

/** What Read my CVs came to when there is nothing to review. */
export const FindAnswerSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("nothing") }),
  /** Codex would not run, and why. */
  Schema.Struct({
    kind: Schema.Literal("refused"),
    reason: RefusedReasonSchema,
    /** For `usageLimit`: when the limit resets, where the tool said. */
    resetsAt: Schema.optionalKey(Schema.String),
    /** For `cliFailed`: where the provider's own tool stopped. */
    step: Schema.optionalKey(AgentStep),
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
  /**
   * The page named another agent than new applications start with, or the person picked another
   * before the run could start, so nothing was sent.
   */
  Schema.Struct({ kind: Schema.Literal("agentChanged"), now: AgentSchema }),
]);
export type FindAnswer = typeof FindAnswerSchema.Type;

/** What Read my CVs came to. The page reads it with the rest of the import (import-state.ts). */
export const FindResultSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("found"), review: ImportReviewSchema }),
  FindAnswerSchema,
  /** The person pressed Stop, and the run kept nothing. */
  Schema.Struct({ kind: Schema.Literal("cancelled") }),
]);
export type FindResult = typeof FindResultSchema.Type;
export const parseFindResult = Schema.decodeUnknownSync(FindResultSchema);

/** What a Save kept, and what comes next. */
export const SavedSchema = Schema.Struct({
  kind: Schema.Literal("saved"),
  /** The new CVs, in the files' order. */
  cvs: Schema.Array(Schema.Int),
  /** The names of the import's files that no CV was made from. */
  leftOut: Schema.Array(Schema.String),
  /** The application that waited for a CV, while it is still at work. */
  application: Schema.optionalKey(Schema.Int),
  /** The search of Find jobs the CV was added from, or null for the start of Find jobs. */
  find: Schema.optionalKey(Schema.NullOr(Schema.Int)),
  /** The CV is built with the agent, which goes on with it. */
  build: Schema.optionalKey(Schema.Literal(true)),
});
export type Saved = typeof SavedSchema.Type;

/** What Save came to: saved, with what comes next, refused (nothing to save, or a choice the review did not offer). */
export const SaveResultSchema = Schema.Union([
  SavedSchema,
  Schema.Struct({ kind: Schema.Literal("refused") }),
  /** No file and no profile gives the person's name, which every CV starts with. */
  Schema.Struct({ kind: Schema.Literal("noName") }),
]);
export type SaveResult = typeof SaveResultSchema.Type;
export const parseSaveResult = Schema.decodeUnknownSync(SaveResultSchema);
