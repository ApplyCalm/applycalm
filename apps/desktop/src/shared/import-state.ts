// The CV import the main process keeps, as its page reads it (ARCHITECTURE §7, step 1). It goes on
// while the person is on another page, so the page asks for it as it opens and again each time the
// main process says that it moved. My profile and the CVs page show its status while they are empty.
import { Schema } from "effect";
import { CvFileRowSchema } from "./import.ts";
import { FieldNameSchema } from "@applycalm/core/import-fields";
import { ImportReviewSchema } from "@applycalm/core/import-review";
import { FindAnswerSchema, SavedSchema } from "./import-review.ts";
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
  /** Tells this import from the one before a run or a new start, which takes no file of it. */
  id: Schema.Int,
  files: Schema.Array(CvFileRowSchema),
  phase: ImportPhaseSchema,
  /** Files the person added are still being opened, so the list lacks them. */
  opening: Schema.Boolean,
  /** The person stopped a run whose program has not ended yet. No other starts before. */
  stopping: Schema.Boolean,
  /** The names of files that were dropped for an import before this one, and so not added. */
  late: Schema.Array(Schema.String),
  /** What the last Save kept, for the page that is open as it ends, whichever pressed Save. */
  saved: Schema.NullOr(
    Schema.Struct({
      /** The review it saved. */
      review: Schema.Int,
      /** Whether that review was still there as the page asked for the import. */
      during: Schema.Boolean,
      result: SavedSchema,
    }),
  ),
});
export type ImportState = typeof ImportStateSchema.Type;
export const parseImportState = Schema.decodeUnknownSync(ImportStateSchema);

/**
 * What a sign for the import would say: the AI reads, or something waits for the person. A CV built
 * with the agent (cv-build.ts) says that the agent makes it, looks for questions, or that it waits.
 */
export const ImportStatusSchema = Schema.NullOr(
  Schema.Literals(["reading", "waits", "building", "asking", "build"]),
);
export type ImportStatus = typeof ImportStatusSchema.Type;
export const parseImportStatus = Schema.decodeUnknownSync(ImportStatusSchema);

const IdSchema = Schema.Int.check(Schema.isGreaterThan(0));

/**
 * What the CV is for: the application that waits for one, or a search of Find jobs, whose start has
 * no search yet. It is null as the person opens the import for itself.
 */
export const PlainForSchema = Schema.NullOr(
  Schema.Union([IdSchema, Schema.Struct({ find: Schema.NullOr(IdSchema) })]),
);
/** The same, or a CV built with the agent, which goes on after the Save (cv-build.ts). */
export const ImportForSchema = Schema.Union([
  PlainForSchema,
  Schema.Struct({ build: Schema.Literal(true) }),
]);
export type ImportFor = typeof ImportForSchema.Type;

/** What Start over leaves: a review, for its files, or the files, for none. */
export const StartFromSchema = Schema.Literals(["review", "files"]);
export type StartFrom = typeof StartFromSchema.Type;

/** More than Save takes, whose own limits tell the person that a text is too long. */
export const FIELD_KEPT_MAX = 200_000;

/** One field of the review as the person left it. */
export const ImportFieldSchema = Schema.Struct({
  review: Schema.Int,
  field: FieldNameSchema,
  value: Schema.String.check(Schema.isMaxLength(FIELD_KEPT_MAX)),
});
export type ImportField = typeof ImportFieldSchema.Type;

export const IMPORT_CHANNELS = {
  open: "import:open",
  keep: "import:keep",
  status: "import:status",
  changed: "import:changed",
} as const;

export interface ImportBridge {
  /** The import as it stands. A CV for an application or a search leads back to it once saved. */
  readonly openCvImport: (from: ImportFor) => Promise<ImportState>;
  /** Keeps what the person changed in the review, for when they come back to it. */
  readonly keepCvImportField: (field: ImportField) => Promise<void>;
  readonly getCvImportStatus: () => Promise<ImportStatus>;
  /** Hears that the import moved on. Gives how to stop hearing it. */
  readonly onCvImportChanged: (listener: () => void) => () => void;
}
