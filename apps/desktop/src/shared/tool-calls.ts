// The page's calls for what the person sets for a provider's own tool.
import { Schema } from "effect";
import { type ToolKey, ToolKeySchema } from "./providers.ts";
import { SettingsSchema } from "./settings.ts";
import type { ToolChange } from "./tool-setup.ts";

/** The settings with the change, or why there is none: nothing encrypts here, or a path is too long. */
const ToolSavedSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("saved"), settings: SettingsSchema }),
  Schema.Struct({ kind: Schema.Literals(["noEncryption", "tooLong"]) }),
]);
export type ToolSaved = typeof ToolSavedSchema.Type;
export const parseToolSaved = Schema.decodeUnknownSync(ToolSavedSchema);

/** What is wrong with a provider's saved fields on this computer now. */
const ToolCheckSchema = Schema.Struct({
  path: Schema.optionalKey(Schema.Literals(["noFile", "notRunnable"])),
  home: Schema.optionalKey(Schema.Literals(["notWhole", "noFolder", "notFolder"])),
  /** The sensitive variables whose saved value cannot be read, by name. */
  unreadable: Schema.Array(Schema.String),
  /** Whether this computer can encrypt a value. Without it, none is stored as sensitive. */
  encrypts: Schema.Boolean,
});
export type ToolCheck = typeof ToolCheckSchema.Type;
export const parseToolCheck = Schema.decodeUnknownSync(ToolCheckSchema);

/** A tool as the page shows it, with the version its last check read. */
export const ShownToolSchema = Schema.Struct({
  tool: ToolKeySchema,
  version: Schema.String.check(Schema.isMaxLength(100)),
});
export type ShownTool = typeof ShownToolSchema.Type;

/** A newer version of a tool, and the command that updates it. */
const NewerToolSchema = Schema.Struct({
  version: Schema.String,
  command: Schema.String,
  /** Whether ApplyCalm can run the command itself. */
  runs: Schema.Boolean,
});
export type NewerTool = typeof NewerToolSchema.Type;
/** "failed" when the registry was asked and gave no answer. */
const NewerAnswerSchema = Schema.Union([NewerToolSchema, Schema.Literal("failed")]);
export type NewerAnswer = typeof NewerAnswerSchema.Type;
export const parseNewerAnswer = Schema.decodeUnknownSync(Schema.NullOr(NewerAnswerSchema));

/** The press of Update: the tool, and the newer version its page offers. */
export const ToolUpdateSchema = ShownToolSchema;
export type ToolUpdate = typeof ToolUpdateSchema.Type;

/** How an update of a tool ended. */
const ToolUpdatedSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("updated"), version: Schema.String }),
  /** The agent works with the tool now, so nothing ran. */
  Schema.Struct({ kind: Schema.Literal("busy") }),
  /** The command ended well, and the tool still says its old version. */
  Schema.Struct({ kind: Schema.Literal("unchanged") }),
  /** What the installer wrote of it, or nothing when it wrote none. */
  Schema.Struct({ kind: Schema.Literal("failed"), reason: Schema.String }),
]);
export type ToolUpdated = typeof ToolUpdatedSchema.Type;
export const parseToolUpdated = Schema.decodeUnknownSync(ToolUpdatedSchema);

/** The newest line of the installer that updates `tool`. */
const ToolUpdatingSchema = Schema.Struct({ tool: ToolKeySchema, line: Schema.String });
export type ToolUpdating = typeof ToolUpdatingSchema.Type;
export const parseToolUpdating = Schema.decodeUnknownSync(ToolUpdatingSchema);

/** The IPC channels behind `ToolSetupBridge`. */
export const TOOL_CHANNELS = {
  change: "settings:tool-change",
  check: "settings:tool-check",
  newer: "settings:tool-newer",
  update: "settings:tool-update",
  updating: "settings:tool-updating",
} as const;

export interface ToolSetupBridge {
  /** Saves the fields given for one setup. Each start of its tool from then on uses them. */
  readonly changeTool: (change: ToolChange) => Promise<ToolSaved>;
  /** Looks at what is saved for the setup of `key`. It starts nothing. */
  readonly checkTool: (key: ToolKey) => Promise<ToolCheck>;
  /** Whether a newer version is out, asked of the registry the tool came from. Null when none is known. */
  readonly newerTool: (shown: ShownTool) => Promise<NewerAnswer | null>;
  /** Runs the command that brings the newest version, which the main process works out itself. */
  readonly updateTool: (update: ToolUpdate) => Promise<ToolUpdated>;
  /** Hears each new line of an update that runs. */
  readonly onToolUpdating: (listener: (updating: ToolUpdating) => void) => () => void;
}
