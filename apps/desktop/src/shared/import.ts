// CV import's files: what the page sends when the person drops files, and what it is shown of each
// (ARCHITECTURE §7, step 1). The text stays in the main process, for the agent (rule 26).
import { CV_FILE_BYTES_MAX, FILE_NAME_MAX } from "@applycalm/core/phone-link/cvs";
import { Schema } from "effect";

/** The largest file read. A CV of text is far smaller, and a scan is refused anyway. */
export { CV_FILE_BYTES_MAX };

/** How much of a file past the size limit is read: enough to tell a PDF. */
export const HEAD_BYTES = 8;

/** What the person calls a file. */
export const FileName = Schema.String.check(Schema.isNonEmpty(), Schema.isMaxLength(FILE_NAME_MAX));

/** A file the person dropped, with its bytes. One past the limit is sent by its size and head. */
export const DroppedFileSchema = Schema.Union([
  Schema.Struct({
    name: FileName,
    bytes: Schema.Uint8Array.check(
      Schema.makeFilter((bytes) => bytes.byteLength <= CV_FILE_BYTES_MAX),
    ),
  }),
  Schema.Struct({
    name: FileName,
    size: Schema.Number.check(Schema.isGreaterThan(CV_FILE_BYTES_MAX)),
    head: Schema.Uint8Array.check(Schema.makeFilter((bytes) => bytes.byteLength <= HEAD_BYTES)),
  }),
]);
export const DroppedFilesSchema = Schema.Array(DroppedFileSchema).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(50),
);
/** Dropped files, and the import they were dropped on, as it can move on while the page reads them. */
export const AddCvFilesSchema = Schema.Struct({ to: Schema.Int, files: DroppedFilesSchema });
export type DroppedFile = typeof DroppedFileSchema.Type;

/**
 * Where a file is: read, a PDF that holds only pictures of text, one that would not open, one that
 * is not a PDF or DOCX, one past the size limit, one past the limit of files, or a second file of
 * a name the import holds.
 */
export const CvFileStateSchema = Schema.Literals([
  "read",
  "pictures",
  "unopened",
  "notCv",
  "tooBig",
  "tooMany",
  "added",
]);
export type CvFileState = typeof CvFileStateSchema.Type;

export const CvFileRowSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  /** `page` and `answers` are what a CV built with the agent is made from (cv-build.ts). */
  kind: Schema.optionalKey(Schema.Literals(["pdf", "docx", "page", "answers"])),
  /** Null for a file that was never opened. */
  size: Schema.NullOr(Schema.Number),
  state: CvFileStateSchema,
  /** It came from a phone, whose import the person can go on with there and here. */
  phone: Schema.optionalKey(Schema.Literal(true)),
});
export type CvFileRow = typeof CvFileRowSchema.Type;

export const RowIdSchema = Schema.String.check(Schema.isPattern(/^\d{1,6}$/));

export const parseCvFileRows = Schema.decodeUnknownSync(Schema.Array(CvFileRowSchema));

/** Why Codex would not run an import, in words the page has for each. */
export const RefusedReasonSchema = Schema.Literals([
  "openCodeCleanup",
  "openCodeFailed",
  "openCodeEffort",
  "piFailed",
  "piEffort",
  "cliFailed",
  "cliEffort",
  "cliMissing",
  "cliSignedOut",
  "codexMissing",
  "signedOut",
  "signInLocked",
  "provider",
  "serverName",
  "homeChanged",
  "folderUnusable",
  "accountFolderChanged",
  "usageLimit",
  "stopped",
]);
export type RefusedReason = typeof RefusedReasonSchema.Type;
