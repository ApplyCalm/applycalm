// The CV import the main process keeps, as its page reads it (ARCHITECTURE §7, step 1). It goes on
// while the person is on another page, so the page asks for it as it opens and again each time the
// main process says that it moved. My profile and the CVs page show its status while they are empty.
import { Schema } from "effect";
import { CvFileRowSchema } from "./import.ts";
import { FieldNameSchema } from "./import-fields.ts";
import { FindAnswerSchema, ImportReviewSchema } from "./import-review.ts";
import { CliProviderSchema } from "./settings.ts";

/** Which AI read the files, so its failure is told of it whatever Settings names since. */
export const ImportRanSchema = Schema.Struct({
  account: Schema.optionalKey(Schema.String),
  cli: Schema.optionalKey(CliProviderSchema),
});
export type ImportRan = typeof ImportRanSchema.Type;

const ImportPhaseSchema = Schema.Union([
  /** The files wait for Read my CVs, or there are none yet. */
  Schema.Struct({ kind: Schema.Literal("files") }),
  Schema.Struct({
    kind: Schema.Literal("reading"),
    /** When the person pressed Read my CVs. */
    since: Schema.String,
  }),
  /** The app itself failed as the files were read. */
  Schema.Struct({ kind: Schema.Literal("failed") }),
  Schema.Struct({
    kind: Schema.Literal("answered"),
    result: FindAnswerSchema,
    ran: ImportRanSchema,
  }),
  Schema.Struct({
    kind: Schema.Literal("review"),
    /** Tells this review from one of another run. */
    id: Schema.Int,
    review: ImportReviewSchema,
    /** Each field the person changed, by its name (import-fields.ts). */
    values: Schema.Record(Schema.String, Schema.String),
    saveFailed: Schema.Boolean,
    /** A Save is under way, which takes no later change with it. */
    saving: Schema.Boolean,
  }),
]);

export const ImportStateSchema = Schema.Struct({
  files: Schema.Array(CvFileRowSchema),
  phase: ImportPhaseSchema,
  /** Files the person added are still being opened, so the list lacks them. */
  opening: Schema.Boolean,
});
export type ImportState = typeof ImportStateSchema.Type;
export const parseImportState = Schema.decodeUnknownSync(ImportStateSchema);

/** What a sign for the import would say: the AI reads, or something waits for the person. */
export const ImportStatusSchema = Schema.NullOr(Schema.Literals(["reading", "waits"]));
export type ImportStatus = typeof ImportStatusSchema.Type;
export const parseImportStatus = Schema.decodeUnknownSync(ImportStatusSchema);

/** The application that waits for a CV, or null as the person opens the import for itself. */
export const ImportForSchema = Schema.NullOr(Schema.Int.check(Schema.isGreaterThan(0)));

/** One field of the review as the person left it. */
export const ImportFieldSchema = Schema.Struct({
  review: Schema.Int,
  field: FieldNameSchema,
  // More than Save takes, whose own limits tell the person that a text is too long.
  value: Schema.String.check(Schema.isMaxLength(200_000)),
});
export type ImportField = typeof ImportFieldSchema.Type;

export const IMPORT_CHANNELS = {
  open: "import:open",
  keep: "import:keep",
  status: "import:status",
  changed: "import:changed",
} as const;

export interface ImportBridge {
  /** The import as it stands. A CV an application waits for leads back to it once saved. */
  readonly openCvImport: (application: number | null) => Promise<ImportState>;
  /** Keeps what the person changed in the review, for when they come back to it. */
  readonly keepCvImportField: (field: ImportField) => Promise<void>;
  readonly getCvImportStatus: () => Promise<ImportStatus>;
  /** Hears that the import moved on. Gives how to stop hearing it. */
  readonly onCvImportChanged: (listener: () => void) => () => void;
}
