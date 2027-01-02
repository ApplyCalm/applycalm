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

/** The channels of a damaged workspace that ApplyCalm keeps beside the one in use. */
export const KEPT_CHANNELS = {
  get: "kept-workspace:get",
  show: "kept-workspace:show",
  putAway: "kept-workspace:put-away",
} as const;
const KeptWorkspaceSchema = Schema.Struct({
  folder: Schema.String,
  /** Whether the person put the notice about it away, or has their work back from a copy. */
  seen: Schema.Boolean,
});
export type KeptWorkspace = typeof KeptWorkspaceSchema.Type;
export const parseKeptWorkspace = Schema.decodeUnknownSync(Schema.NullOr(KeptWorkspaceSchema));

/** What the page asks of the main process about that workspace. */
export interface KeptWorkspaceCalls {
  /** The one that moved aside last, while its folder is there. */
  readonly getKeptWorkspace: () => Promise<KeptWorkspace | undefined>;
  /** The system's file manager opens where it is, with it chosen. */
  readonly showKeptWorkspace: () => Promise<void>;
  /** Shows the notice about it no more. The workspace stays where it is. */
  readonly putKeptWorkspaceAway: () => Promise<void>;
}

/** What the page asks of the main process to use a copy of a workspace. */
export interface BackupBridge extends KeptWorkspaceCalls {
  /** Prompts for a folder an export made, and tells what it holds. Nothing changes yet. */
  readonly chooseBackup: () => Promise<BackupChoice>;
  /** Uses the copy chosen last: the app closes and starts again on it. */
  readonly restoreBackup: () => Promise<void>;
}
