// A new CV from a file on a phone, as both sides say it (ARCHITECTURE §8): the file on its way, the AI
// at work on it on the computer, and the review of what it found. The computer has one import for the
// whole app, so a phone can go on with one that another phone began, and the computer with either.
import { Schema } from "effect";
import { ImportReviewSchema, ImportSaveSchema } from "../import-review.ts";
import { Moment } from "./fields.ts";
import { PhoneAgent } from "./find-jobs.ts";

/** Names an import from one start to the next. A run names it anew, and so does a restart of the
 * computer, so a press that comes late never meets another one. */
const Import = Schema.String.check(Schema.isMaxLength(64));
/** Names what the phone showed: a review, or who gets the text. A press that names another does
 * nothing. */
const Mark = Schema.String.check(Schema.isPattern(/^[\da-f]{64}$/u));

/** Who would read the file. A phone shows neither a Codex account nor what the person set for an AI's
 * own tool, so `recipient` is another once any of it is, and a yes holds for the one it was about. */
const Reader = Schema.Struct({
  ...PhoneAgent.fields,
  recipient: Mark,
  /** The person typed launch arguments or variables for its tool, which can name another provider. */
  own: Schema.optionalKey(Schema.Literal(true)),
});
export type CvReader = typeof Reader.Type;

/** What a part of the file came to. After any answer but `more` the computer holds no part of it. */
export const NewCvAnswer = Schema.Literals([
  /** The computer waits for the next part. */
  "more",
  /** It has all of it and could read it. Where that stands now is in the import itself. */
  "here",
  /** Another import is open, or the AI reads the file of this one. */
  "busy",
  "tooBig",
  /** Its bytes are of no PDF and no Word file. */
  "notCv",
  /** It is a PDF or a Word file that does not open. */
  "unopened",
  /** It opens and holds no text, as a scan. */
  "pictures",
  /** The part does not follow the last one the computer has, as after a new connection. */
  "apart",
]);
export type NewCvAnswer = typeof NewCvAnswer.Type;

/** An import with the file of a phone, and that file. */
const made = {
  import: Import,
  file: Schema.Struct({
    name: Schema.String,
    /** SHA-256 of its bytes in hex, by which a phone knows the file it sent. */
    digest: Schema.String,
  }),
};

/** How far the import is. */
const Now = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("none") }),
  /** It has the computer's own files, or is a CV the agent builds there. A phone hears no more of it. */
  Schema.Struct({ kind: Schema.Literal("other") }),
  /** The file is there, and the AI has not read it or brought nothing. */
  Schema.Struct({
    kind: Schema.Literal("file"),
    ...made,
    /** The computer still opens it. */
    opening: Schema.optionalKey(Schema.Literal(true)),
    /** The person stopped the AI, whose program has not ended yet. */
    stopping: Schema.optionalKey(Schema.Literal(true)),
    /** Who would read it, or null while that account is gone. */
    agent: Schema.NullOr(Reader),
    /** Why the last run brought nothing, in the computer's own word for it, and when a limit resets. */
    ended: Schema.optionalKey(
      Schema.Struct({ why: Schema.String, resetsAt: Schema.optionalKey(Moment) }),
    ),
  }),
  Schema.Struct({ kind: Schema.Literal("reading"), ...made, since: Moment }),
  Schema.Struct({
    kind: Schema.Literal("review"),
    ...made,
    review: ImportReviewSchema,
    /** Each field that someone changed on the computer, by its name (import-fields.ts). */
    values: Schema.Record(Schema.String, Schema.String),
    mark: Mark,
    /** A Save is under way. */
    saving: Schema.optionalKey(Schema.Literal(true)),
  }),
]);

/** The import as a phone reads it. */
export const PhoneCvImport = Schema.Struct({
  now: Now,
  /** The last one that was saved since the computer's app started: the CV it made, and whether the
   * phone that asks saved it. */
  saved: Schema.NullOr(
    Schema.Struct({ import: Import, cv: Schema.NullOr(Schema.String), here: Schema.Boolean }),
  ),
});
export type PhoneCvImport = typeof PhoneCvImport.Type;
export type ImportNow = PhoneCvImport["now"];

/** Stop, and Remove the file with all that was found in it. */
export const CvImportPress = Schema.Struct({ import: Import });
/** Has the AI read the file, and names the one the phone showed. No other gets it. */
export const ReadCvImport = Schema.Struct({ import: Import, to: Reader });
/** What the person keeps of the review, as the computer's own page sends it. */
export const SaveCvImport = Schema.Struct({
  import: Import,
  mark: Mark,
  kept: ImportSaveSchema,
});

/** What a press came to. */
export const CvImportPressed = Schema.Literals([
  "done",
  /** The import is another than the phone showed, so nothing changed. */
  "changedSince",
  /** It would go to another AI than the phone named, so nothing was sent. */
  "agentChanged",
]);
export type CvImportPressed = typeof CvImportPressed.Type;

/** What Save came to. */
export const CvImportSaved = Schema.Union([
  Schema.Struct({ saved: Schema.String }),
  /** The review is another than the phone showed, or is over, so this press saved nothing. */
  Schema.Literal("changedSince"),
]);
export type CvImportSaved = typeof CvImportSaved.Type;

/** What a phone hears of the import with what waits, and a number that is another one each time
 * something of it changes. */
export const CvImportTold = Schema.Struct({
  at: Schema.Int,
  kind: Schema.Literals(["other", "file", "reading", "review"]),
  /** The name of the phone's file. */
  file: Schema.optionalKey(Schema.String),
});
