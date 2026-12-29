// The page's calls for the setups the person adds to a provider: one more, its name and colour, and
// its removal. A Codex account keeps the calls it has for its name, its colour and its removal.
import { Schema } from "effect";
import { AccountColourSchema, SetupNameSchema } from "./account-look.ts";
import { SetupIdSchema, ToolKeySchema } from "./providers.ts";
import { SettingsSchema } from "./settings.ts";
import { toolChangeOn } from "./tool-setup.ts";

/** What the steps of Add provider gave: whose setup it is, its name and what its tool starts with. */
export const setupAddOn = (platform: NodeJS.Platform) =>
  Schema.Struct({
    name: SetupNameSchema,
    colour: Schema.optionalKey(AccountColourSchema),
    /** The fields the person typed. The folder of a Codex account is its `CODEX_HOME`. */
    tool: toolChangeOn(platform).check(Schema.makeFilter(({ setup }) => setup === undefined)),
  });
export type SetupAdd = ReturnType<typeof setupAddOn>["Type"];

/** Why no account was made: what is wrong with a path, or that nothing encrypts a value. */
const REFUSED = ["noFolder", "noAccess", "inData", "shared", "tooLong", "noEncryption"] as const;
const SetupAddedSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("added"), id: SetupIdSchema, settings: SettingsSchema }),
  Schema.Struct({ kind: Schema.Literals(REFUSED) }),
]);
export type SetupAdded = typeof SetupAddedSchema.Type;
export const parseSetupAdded = Schema.decodeUnknownSync(SetupAddedSchema);

/** A new name for an added setup, or a colour for any, null to take its colour away. */
export const SetupLookSchema = Schema.Union([
  Schema.Struct({ id: SetupIdSchema, name: SetupNameSchema }),
  Schema.Struct({ id: ToolKeySchema, colour: Schema.NullOr(AccountColourSchema) }),
]);
export type SetupLook = typeof SetupLookSchema.Type;

/** The IPC channels behind `SetupBridge`. */
export const SETUP_CHANNELS = {
  add: "settings:setup-add",
  look: "settings:setup-look",
  remove: "settings:setup-remove",
} as const;

export interface SetupBridge {
  /** Adds a setup of a provider, Codex's as one more account. Its tool starts at its first use. */
  readonly addSetup: (add: SetupAdd) => Promise<SetupAdded>;
  readonly changeSetupLook: (look: SetupLook) => Promise<typeof SettingsSchema.Type>;
  /** Removes an added setup of a provider other than Codex. Its tool's own folder stays. */
  readonly removeSetup: (id: string) => Promise<typeof SettingsSchema.Type>;
}
