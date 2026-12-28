// The person's own CVs as a phone lists, opens and changes them (ARCHITECTURE §8). It is apart from
// the desktop's own view, so that one can change without breaking a phone.
import { Schema } from "effect";
import { PhoneApplications } from "./applications.ts";
import { PagePicture } from "./job.ts";

/** What a CV says of itself, bounded as a CV import bounds it, so any saved CV fits. */
export const CV_NAME_MAX = 100;
export const CV_TITLE_MAX = 200;
export const CV_SUMMARY_MAX = 2000;

const Texts = Schema.Array(Schema.String);

/** Every CV, the one used last first. A row holds none of the CV's text. */
export const PhoneCvs = Schema.Struct({
  cvs: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      language: Schema.String,
      title: Schema.String,
      /** When an application last used it, or null before any did. */
      lastUsedAt: Schema.NullOr(Schema.String),
      /** Employers get the person's own file, and not ApplyCalm's PDF. */
      sendsOwn: Schema.optionalKey(Schema.Literal(true)),
    }),
  ),
});
export type PhoneCvs = typeof PhoneCvs.Type;

/** What the person changes on a CV's form. */
const form = {
  id: Schema.String,
  name: Schema.String,
  language: Schema.String,
  title: Schema.String,
  summary: Schema.String,
  /** The profile entries it shows, in its order. */
  entries: Texts,
  /** The person's own order of its skills, or empty while they follow its entries. */
  skillOrder: Texts,
  template: Schema.String,
  /** Names what the person read. A change that names another is refused. */
  mark: Schema.String,
};

/** One CV, or null when it is not there any more. */
export const PhoneCv = Schema.NullOr(
  Schema.Struct({
    ...form,
    /** Every profile entry it may show. */
    choices: Schema.Array(
      Schema.Struct({ id: Schema.String, name: Schema.String, org: Schema.String, skills: Texts }),
    ),
    /** The person's own file, by its record. */
    file: Schema.optionalKey(
      Schema.Struct({
        name: Schema.String,
        kind: Schema.Literals(["pdf", "docx"]),
        /** Whether text can be read from it. An employer's system may read nothing from a scan. */
        hasText: Schema.Boolean,
        /** Whether employers get it, and not ApplyCalm's PDF. */
        goes: Schema.Boolean,
        /** SHA-256 of its bytes in hex, by which a phone knows the file it sent. A computer from before
         * this names none. */
        digest: Schema.optionalKey(Schema.String),
        /** The computer has its record and can't read it now. It can't be shown or chosen, and goes with
         * the CV when that is removed. */
        unread: Schema.optionalKey(Schema.Literal(true)),
      }),
    ),
    /** The applications that used it, as the first part of the list of applications has them. */
    usedBy: PhoneApplications,
  }),
);
export type PhoneCv = NonNullable<typeof PhoneCv.Type>;

/** A page of the CV as it is saved, or why there is none. */
export const CvPicture = Schema.Union([
  /** The mark is of the CV it was drawn from, so that no view mixes the pages of two. */
  Schema.Struct({ ...PagePicture.fields, mark: Schema.String }),
  Schema.Literals([
    "gone",
    /** The person's own file is no PDF, does not open or is not there. */
    "noPicture",
    /** The file has no such page any more. */
    "noPage",
  ]),
]);
export type CvPicture = typeof CvPicture.Type;

/** What a change from the phone came to. */
export const CvChange = Schema.Literals([
  "done",
  /** The CV is another than the phone showed, so nothing changed. */
  "changedSince",
  "gone",
]);
export type CvChange = typeof CvChange.Type;

/** The largest CV file ApplyCalm takes, 10 MiB. */
export const CV_FILE_BYTES_MAX = 10 * 1024 * 1024;
/** The longest name of a file it takes. */
export const FILE_NAME_MAX = 255;
/** The most of a file that goes in one message. It is small, so a slow connection still shows how far
 * the file is and can be stopped. */
export const FILE_PART_BYTES = 128 * 1024;

/** What a part of a file from the phone came to. After any answer but `more` the computer holds
 * nothing of the file. */
export const CvFileAnswer = Schema.Literals([
  /** The computer waits for the next part. */
  "more",
  ...CvChange.literals,
  "tooBig",
  /** Its bytes are of no PDF and no Word file. */
  "notCv",
  /** It is a PDF or a Word file that does not open. */
  "unopened",
  /** The part does not follow the last one the computer has, as after a new connection. */
  "apart",
]);
export type CvFileAnswer = typeof CvFileAnswer.Type;
