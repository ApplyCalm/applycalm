// What Settings asks of a copy of a workspace before it is used in place of the present one.
import { Schema } from "effect";

/** Why a folder cannot be used: what it lacks, or that it is the workspace in use. */
export const BackupTroubleSchema = Schema.Literals([
  "notWorkspace",
  "damaged",
  "otherVersion",
  "inUse",
]);
export type BackupTrouble = typeof BackupTroubleSchema.Type;

export const BackupChoiceSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("cancelled") }),
  Schema.Struct({ kind: Schema.Literal("refused"), reason: BackupTroubleSchema }),
  Schema.Struct({
    kind: Schema.Literal("ready"),
    folder: Schema.String,
    /** When the copy was made, while its folder has the name the app gave it. */
    made: Schema.NullOr(Schema.String),
    applications: Schema.Int,
    /** How many files and folders its database names that are not in it. */
    missing: Schema.Int,
    /** Where the present workspace moves to. */
    aside: Schema.String,
  }),
]);
export type BackupChoice = typeof BackupChoiceSchema.Type;
export const parseBackupChoice = Schema.decodeUnknownSync(BackupChoiceSchema);
