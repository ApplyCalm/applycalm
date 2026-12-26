// The report of a problem the person writes for ApplyCalm's GitHub page, and the calls the page
// makes for it. The app sends nothing: the person's own browser opens the page (PRIVACY.md).
import { Schema } from "effect";

/** The most characters a title takes, so that it fits in an address on every system. */
export const TITLE_MAX = 200;
/** The most characters each part of a report takes. */
export const PART_MAX = 6000;
// Its three parts, their headings, and the marks around the details.
const BODY_MAX = 6 * PART_MAX;

const Body = Schema.String.check(Schema.isMaxLength(BODY_MAX));
const Title = Schema.String.check(Schema.isMaxLength(TITLE_MAX));

/** A report as it stands, which may have no title yet. */
export const ProblemDraftSchema = Schema.Struct({ title: Title, body: Body });
export const ProblemReportSchema = Schema.Struct({
  title: Title.check(Schema.isMinLength(1)),
  body: Body,
});
export type ProblemReport = typeof ProblemReportSchema.Type;

/** What a report can seem to hold that the person may not want others to read. */
export const PRIVATE_KINDS = ["name", "email", "phone", "key", "link", "path", "company"] as const;
const PrivateKindSchema = Schema.Literals(PRIVATE_KINDS);
export type PrivateKind = typeof PrivateKindSchema.Type;

/** What the person reads of their report before it goes to the browser. */
export const ProblemCheckSchema = Schema.Struct({
  /** The whole report fits in the address. Without it, the title goes alone, the rest is copied. */
  whole: Schema.Boolean,
  mayHold: Schema.Array(PrivateKindSchema),
  /** Without it, the workspace could not be read, so no name, phone or company was looked for. */
  knewPerson: Schema.Boolean,
});
export type ProblemCheck = typeof ProblemCheckSchema.Type;

/**
 * How opening GitHub went: with the whole report, with the title alone and the rest copied, or not
 * at all, because the browser did not open or the rest could not be copied first.
 */
export const ProblemOpenedSchema = Schema.Literals(["whole", "pasting", "noBrowser", "noCopy"]);
export type ProblemOpened = typeof ProblemOpenedSchema.Type;

export const PROBLEM_CHANNELS = {
  details: "problem:details",
  check: "problem:check",
  open: "problem:open",
  copy: "problem:copy",
} as const;

export interface ProblemBridge {
  /** The technical details as the app knows them now. It runs nothing and reads no log. */
  readonly getProblemDetails: () => Promise<string>;
  readonly checkProblem: (draft: ProblemReport) => Promise<ProblemCheck>;
  /** Opens a new issue on ApplyCalm's GitHub page in the person's browser. */
  readonly openProblem: (report: ProblemReport) => Promise<ProblemOpened>;
  /** Answers false when nothing was copied. */
  readonly copyProblem: (draft: ProblemReport) => Promise<boolean>;
}
