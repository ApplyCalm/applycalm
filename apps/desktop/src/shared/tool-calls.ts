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
const NewerToolSchema = Schema.Struct({ version: Schema.String, command: Schema.String });
export type NewerTool = typeof NewerToolSchema.Type;
/** "failed" when the registry was asked and gave no answer. */
const NewerAnswerSchema = Schema.Union([NewerToolSchema, Schema.Literal("failed")]);
export type NewerAnswer = typeof NewerAnswerSchema.Type;
export const parseNewerAnswer = Schema.decodeUnknownSync(Schema.NullOr(NewerAnswerSchema));

/** The IPC channels behind `ToolSetupBridge`. */
export const TOOL_CHANNELS = {
  change: "settings:tool-change",
  check: "settings:tool-check",
  newer: "settings:tool-newer",
} as const;

export interface ToolSetupBridge {
  /** Saves the fields given for one setup. Each start of its tool from then on uses them. */
  readonly changeTool: (change: ToolChange) => Promise<ToolSaved>;
  /** Looks at what is saved for the setup of `key`. It starts nothing. */
  readonly checkTool: (key: ToolKey) => Promise<ToolCheck>;
  /** Whether a newer version is out, asked of the registry the tool came from. Null when none is known. */
  readonly newerTool: (shown: ShownTool) => Promise<NewerAnswer | null>;
}
