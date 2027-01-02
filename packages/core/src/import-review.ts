// What the review of a CV import shows of the agent's proposal, set beside My profile by the main
// process (ARCHITECTURE §7, step 1), and what the person's Save sends of it. The computer's page and
// the phone app read both from here.
import { Schema } from "effect";

/** The most CVs one import takes, as many as the agent's proposal may hold. */
export const CV_FILES_MAX = 10;

/**
 * How many entries an import holds. An agent gives up to 500, and the new lines of each job My
 * profile holds become an entry of their own (cv-given.ts).
 */
export const IMPORT_ENTRIES_MAX = 1000;
/** The most links the agent gives of one file. */
const LINKS_MAX = 20;

/** A file the import keeps as a CV, with the name and title the agent read from it. */
export const ReviewCvSchema = Schema.Struct({
  file: Schema.String,
  language: Schema.String,
  name: Schema.String,
  title: Schema.String,
  /** For a CV built with the agent or from a phone's file, the summary it gets. One of the computer's
   * own files shows on the CV's page. */
  summary: Schema.optionalKey(Schema.String),
});

/**
 * A contact fact the files, or the files and My profile, give differently. For a CV built with the
 * agent or from a phone's file it is each new one, which an empty choice leaves out.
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
  /** The person keeps the job out of their CVs, and so what the import adds to it. */
  keptOut: Schema.optionalKey(Schema.Boolean),
  entries: Schema.Array(ReviewEntrySchema),
});
export type ReviewGroup = typeof ReviewGroupSchema.Type;

/** What the review of a file from a phone shows besides, so that it holds all that Save writes. */
const WholeSchema = Schema.Struct({
  /** The links of the file that My profile lacks. */
  links: Schema.Array(Schema.String),
  /** What My profile holds already, as it has it, which the new CV shows too. */
  held: Schema.Array(Schema.Struct({ org: Schema.String, title: Schema.String })),
});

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
  /** For a file from a phone. The person can then leave out each part, a new job too. */
  whole: Schema.optionalKey(WholeSchema),
});
export type ImportReview = typeof ImportReviewSchema.Type;

/**
 * The entries whose end the person has to give: those they keep, by id, and a job with an entry
 * kept under it. A job of the computer's own files is saved in any case, with its title and dates alone.
 */
export const endsAsked = (
  { groups, unsaid, whole }: ImportReview,
  keep: readonly string[],
): readonly ReviewEntry[] =>
  groups.flatMap(({ entries }) => {
    const always = unsaid === undefined && whole === undefined;
    const saved = always || entries.some(({ id }) => keep.includes(id));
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
  link: 500,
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
      /** The person left out the summary that the review showed. */
      noSummary: Schema.optionalKey(Schema.Literal(true)),
    }),
  ).check(Schema.isMaxLength(CV_FILES_MAX)),
  /** For each fact the files gave differently, the one the person chose. */
  contact: Schema.Struct({
    fullName: Schema.optionalKey(Text(IMPORT_MAX.fullName)),
    email: Schema.optionalKey(Text(320)),
    phone: Schema.optionalKey(Text(50)),
    location: Schema.optionalKey(Text(200)),
  }),
  /** The links the person keeps, of a review that shows them. Another one saves all of them. */
  links: Schema.optionalKey(
    Schema.Array(Text(IMPORT_MAX.link)).check(Schema.isMaxLength(LINKS_MAX)),
  ),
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
