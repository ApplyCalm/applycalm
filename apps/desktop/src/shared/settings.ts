// The person's interface settings, shared by the main process and the page.
import { type CliProvider, cliModelOf, cliProviders } from "@applycalm/harness-bridge/cli/provider";
import { piLevels } from "@applycalm/harness-bridge/pi/model-options";
import { Schema } from "effect";
import {
  AccountColourSchema,
  type AccountLook,
  accountLook,
  OwnCodexSchema,
  SetupNameSchema,
} from "./account-look.ts";
import { LookSchema } from "./browser.ts";
import { browserProfileFields } from "./browser-profiles.ts";
import { choiceFields } from "./choices.ts";
import { MenuModelsSchema } from "./menu-models.ts";
import {
  providerOf,
  providerOfKey,
  SetupIdSchema,
  setupIdOf,
  setupOfProvider,
} from "./providers.ts";
import { MAX_SETUPS, setupFields } from "./setups.ts";
import { ToolSetupSchema, ToolSetupsSchema } from "./tool-setup.ts";
import { type Language, LANGUAGES, languageOfTag, SOURCE_LANGUAGE } from "./languages.ts";

export const LanguageSchema = Schema.Literals(LANGUAGES);
/** The digits of the app's numbers and dates: 0123 or ٠١٢٣ (ARCHITECTURE §12.2). */
export const DigitsSchema = Schema.Literals(["latn", "arab"]);
/** How much each run of the agent shows: its steps, or each call it made too (T3_FEATURES). */
export const ActivityViewSchema = Schema.Literals(["simple", "detailed"]);
export const AppearanceSchema = Schema.Literals(["light", "dark", "system"]);
export const SafeSingleLine = (max: number) =>
  Schema.String.check(Schema.isMaxLength(max), Schema.isPattern(/^[^\0\r\n]*$/));

/** A Codex account's id, which ApplyCalm makes: `codex-` and a UUID. */
export const CodexAccountIdSchema = Schema.String.check(
  Schema.isPattern(/^codex-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
);
const HomeSchema = SafeSingleLine(1024);

/** A Codex account beside the Codex in the person's own home (ARCHITECTURE §3.4). */
export const CodexAccountSchema = Schema.Struct({
  ...accountLook,
  id: CodexAccountIdSchema,
  name: SetupNameSchema,
  /** A Codex home the person named. Omitted, the account's home is in ApplyCalm's data folder. */
  home: Schema.optionalKey(HomeSchema),
  /** What the person typed for its own starts. Omitted, it starts with what Codex has. */
  tool: Schema.optionalKey(ToolSetupSchema),
});

/** What Add account asks for: a name, and a Codex home the person already has, or none. */
export const CodexAccountAddSchema = Schema.Struct({
  name: SetupNameSchema,
  home: Schema.optionalKey(HomeSchema),
});
export const CodexAccountRenameSchema = Schema.Struct({
  id: CodexAccountIdSchema,
  name: SetupNameSchema,
});
/** Remove, with whether the person read that their default Codex folder goes with the account's. */
export const CodexAccountRemoveSchema = Schema.Struct({
  id: CodexAccountIdSchema,
  holdsDefault: Schema.Boolean,
});
/** An account, or null for the Codex in the person's own home. */
export const CodexAccountRefSchema = Schema.NullOr(CodexAccountIdSchema);
/** A colour for an account, or null to take its colour away. */
export const CodexAccountColourSchema = Schema.Struct({
  account: CodexAccountRefSchema,
  colour: Schema.NullOr(AccountColourSchema),
});
/** Whether Settings may ask Codex for the account's email and plan, and show them. */
export const CodexAccountDetailsSchema = Schema.Struct({
  account: CodexAccountRefSchema,
  show: Schema.Boolean,
});

export const ModelSourceSchema = Schema.Literals(["free", "direct"]);
export const OpenCodeReadSchema = Schema.Union([
  ModelSourceSchema,
  Schema.Literal("refreshDirect"),
  /** The direct models of a setup the person added. */
  Schema.Struct({
    account: setupIdOf("opencode"),
    read: Schema.Literals(["direct", "refreshDirect"]),
  }),
]);
export type OpenCodeRead = typeof OpenCodeReadSchema.Type;
export const OpenCodeModelId = Schema.String.check(
  Schema.isPattern(/^[a-z0-9-]{1,40}\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,160}$/u),
);
const Effort = SafeSingleLine(40);
/** The levels the agent says the model takes, none when empty, or left out when it did not say. */
const levels = { reasoningEfforts: Schema.optionalKey(Schema.Array(Effort)) };
export const OpenCodeModels = Schema.Array(
  Schema.Struct({ id: OpenCodeModelId, name: SafeSingleLine(200), ...levels }),
);
export type OpenCodeModels = typeof OpenCodeModels.Type;
export const parseOpenCodeModels = Schema.decodeUnknownSync(OpenCodeModels);
export const PiModelId = OpenCodeModelId.check(
  Schema.isPattern(/^(?:openai|anthropic|mistral)\//u),
);
export const isPiModelId = Schema.is(PiModelId);
const PiEffort = Schema.Literals(piLevels);
export type PiEffort = typeof PiEffort.Type;
export const PiModels = Schema.Array(
  Schema.Struct({
    id: PiModelId,
    name: SafeSingleLine(200),
    reasoningEfforts: Schema.Array(PiEffort),
  }),
);
export type PiModels = typeof PiModels.Type;
/** Asks Pi's own setup, anew with "refresh", or one the person added. */
export const PiReadSchema = Schema.Union([
  Schema.Literal("refresh"),
  Schema.Struct({ account: setupIdOf("pi"), refresh: Schema.optionalKey(Schema.Literal(true)) }),
]);
export type PiRead = typeof PiReadSchema.Type;
export const parsePiModels = Schema.decodeUnknownSync(PiModels);
export const CliProviderSchema = Schema.Literals(cliProviders);
/** A provider with its own command line tool and one of its models, such as `claude/opus`. */
export const CliModelId = SafeSingleLine(200).check(
  Schema.isPattern(/^[a-z]+\/[a-zA-Z0-9]/u),
  Schema.makeFilter((id) => cliModelOf(id) !== undefined),
);
export const isCliModelId = Schema.is(CliModelId);
const CliModel = Schema.Struct({ id: CliModelId, name: SafeSingleLine(200), ...levels });
export const isCliModel = Schema.is(CliModel);
export const CliModels = Schema.Array(CliModel);
/** What a provider's own tool answered when asked for its models. */
export const CliCatalogSchema = Schema.Struct({
  state: Schema.Literals(["models", "missing", "signedOut", "failed"]),
  models: CliModels,
});
export type CliCatalog = typeof CliCatalogSchema.Type;
export const parseCliCatalog = Schema.decodeUnknownSync(CliCatalogSchema);
export const CliReadSchema = Schema.Struct({
  provider: CliProviderSchema,
  /** The setup the person added, or the provider's own. */
  account: Schema.optionalKey(SetupIdSchema),
  /** Asks the tool again, whatever it answered before. */
  fresh: Schema.optionalKey(Schema.Literal(true)),
}).check(setupOfProvider);
export type CliRead = typeof CliReadSchema.Type;
export const CliFoundSchema = Schema.Array(CliProviderSchema);
export const parseCliFound = Schema.decodeUnknownSync(CliFoundSchema);
/** The provider `id` belongs to when it names a model of a provider with its own tool. */
export const cliOf = (id: string | null | undefined): CliProvider | undefined =>
  id ? cliModelOf(id)?.provider : undefined;

interface NamedAgents {
  readonly piModel?: string;
  readonly piEffort?: string;
  readonly openCode?: unknown;
  readonly cliModel?: string;
  readonly cliEffort?: string;
}
const oneAgent = Schema.makeFilter(
  (item: NamedAgents) =>
    (item.piModel !== undefined || item.piEffort === undefined) &&
    (item.cliModel !== undefined || item.cliEffort === undefined) &&
    [item.piModel, item.openCode, item.cliModel].filter((agent) => agent !== undefined).length < 2,
);
const OpenCodeChoiceSchema = Schema.Struct({
  source: ModelSourceSchema,
  model: OpenCodeModelId,
  /** The reasoning level of runs. Omitted, OpenCode uses its own. */
  effort: Schema.optionalKey(Effort),
}).check(
  Schema.makeFilter(
    ({ source, model }) => source === "direct" && /^(?:openai|anthropic|mistral)\//u.test(model),
  ),
);
export type OpenCodeChoice = typeof OpenCodeChoiceSchema.Type;
export const isOpenCodeChoice = Schema.is(OpenCodeChoiceSchema);
export type ModelSource = typeof ModelSourceSchema.Type;

/** The providers in the agent menu from the start. Pi and OpenCode join it when the person adds them. */
const MenuProviderSchema = Schema.Literals(["codex", ...cliProviders]);
export type MenuProvider = typeof MenuProviderSchema.Type;

/** The steps of the set-up a new data folder opens on, in its order (PRD, Journey A). */
export const SETUP_STEPS = ["welcome", "ai", "cvs", "preferences"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

const pickerProviders = {
  piInPicker: Schema.optionalKey(Schema.Boolean),
  directInPicker: Schema.optionalKey(Schema.Boolean),
};

/** How the app tells of an application that needs the person: T3 Code's four choices. */
export const NoticeModeSchema = Schema.Literals(["off", "banner", "sound", "both"]);
export type NoticeMode = typeof NoticeModeSchema.Type;
/** What the person chose for the time the agent works. */
const whileWorking = {
  /** Omitted, a banner with no sound. */
  notices: Schema.optionalKey(NoticeModeSchema),
  /** Whether the computer stays awake while a turn works. Omitted, it does. */
  keepAwake: Schema.optionalKey(Schema.Boolean),
};

/** The days without activity an application may settle after, with 0 for never. */
export const SETTLE_DAYS = [0, 7, 14, 30] as const;
export const SettleDaysSchema = Schema.Literals(SETTLE_DAYS);
export type SettleDays = typeof SettleDaysSchema.Type;
/** Omitted, an application settles after T3 Code's 7 days. */
const settling = { settleAfterDays: Schema.optionalKey(SettleDaysSchema) };

/** The days after an application is sent that its follow-up reminder may come, with 0 for off. */
export const FOLLOW_UP_DAYS = [0, 7, 14, 21] as const;
export const FollowUpDaysSchema = Schema.Literals(FOLLOW_UP_DAYS);
export type FollowUpDays = typeof FollowUpDaysSchema.Type;
/** Omitted, the reminder comes after a week. */
const followingUp = { followUpAfterDays: Schema.optionalKey(FollowUpDaysSchema) };

/** How many applications the person wants to send in a week, with 0 for no goal. */
export const WEEKLY_GOALS = [0, 3, 5, 10] as const;
export const WeeklyGoalSchema = Schema.Literals(WEEKLY_GOALS);
export type WeeklyGoal = typeof WeeklyGoalSchema.Type;
/** Omitted, there is no goal. */
const aiming = { weeklyGoal: Schema.optionalKey(WeeklyGoalSchema) };

/**
 * The agent an application's next turns run with (T3_FEATURES row 68): a setup the person added,
 * null for the provider's own, and its model, effort and speed, each null for the provider's own.
 */
export const AgentSchema = Schema.Struct({
  pi: Schema.optionalKey(Schema.Literal(true)),
  openCode: Schema.optionalKey(Schema.Literal(true)),
  cli: Schema.optionalKey(CliProviderSchema),
  account: Schema.NullOr(SetupIdSchema),
  model: Schema.NullOr(SafeSingleLine(200)),
  effort: Schema.NullOr(Effort),
  serviceTier: Schema.NullOr(Effort),
});
/** The agent new applications start with while the default one is at its usage limit. */
export const FallbackSchema = AgentSchema.check(
  Schema.makeFilter((agent) => {
    const { pi, openCode, cli, model, account } = agent;
    if (account !== null && providerOfKey(account) !== providerOf(agent)) return false;
    if (cli) return !pi && !openCode && cliOf(model) === cli;
    if (openCode) return !pi && isOpenCodeChoice({ source: "direct", model });
    return !pi || isPiModelId(model);
  }),
);

/** A setup is one of the provider whose model the same change names. */
const setupOfItsModel = Schema.makeFilter(
  (change: NamedAgents & { readonly agentSetup?: string }) => {
    if (change.agentSetup === undefined) return true;
    const { piModel, openCode, cliModel } = change;
    const named = piModel ? "pi" : openCode ? "opencode" : cliOf(cliModel);
    return named !== undefined && providerOfKey(change.agentSetup) === named;
  },
);

/** Whether the app listens for others, and the port they find it on. */
const ListeningSchema = Schema.Struct({
  on: Schema.Boolean,
  port: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1024, maximum: 65_535 }))),
});

/** The tools beside Codex that can run with the person's own setup, each by a yes of its own. */
const OwnSetupToolsSchema = Schema.Array(Schema.Literals(["claude"])).check(Schema.isMaxLength(1));

export const SettingsSchema = Schema.Struct({
  ...pickerProviders,
  /** One entry for each provider whose models the person hid or ordered in the agent menu. */
  menuModels: Schema.optionalKey(Schema.Array(MenuModelsSchema).check(Schema.isMaxLength(10))),
  /** The providers the person took out of the agent menu. */
  offMenu: Schema.optionalKey(Schema.Array(MenuProviderSchema)),
  ...whileWorking,
  ...settling,
  ...followingUp,
  ...aiming,
  ...choiceFields,
  piEffort: Schema.optionalKey(PiEffort),
  piModel: Schema.optionalKey(PiModelId),
  openCode: Schema.optionalKey(OpenCodeChoiceSchema),
  cliModel: Schema.optionalKey(CliModelId),
  /** The reasoning level of runs with `cliModel`. Omitted, its tool uses its own. */
  cliEffort: Schema.optionalKey(Effort),
  fallback: Schema.optionalKey(FallbackSchema),
  /** The level and speed each model had as the person picked another, by its setup and its id. */
  levels: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Struct({ effort: Schema.NullOr(Effort), serviceTier: Schema.NullOr(Effort) }),
    ),
  ),
  /** When the person last signed in to or out of each tool or Codex account here (signed-in-since.ts). */
  signedIn: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  /** Those of them they signed out of last. */
  signedOut: Schema.optionalKey(Schema.Array(Schema.String)),
  /** The step of the set-up the person is at. Left out once they finished or left it. */
  setup: Schema.optionalKey(Schema.Literals(SETUP_STEPS)),
  language: LanguageSchema,
  appearance: AppearanceSchema,
  /** The look every tab of the browser starts with. Omitted, its pages look as the app does. */
  digits: Schema.optionalKey(DigitsSchema),
  /** How much each run of the agent shows. Omitted, it shows its steps alone. */
  activity: Schema.optionalKey(ActivityViewSchema),
  browserLook: Schema.optionalKey(LookSchema),
  ...browserProfileFields,
  /** Phone access, and the port phones find this computer on. Only phone-access.ts changes it. */
  phones: Schema.optionalKey(ListeningSchema),
  /** Whether agents outside the app may suggest jobs. Only outside-agents.ts changes it. */
  outsideAgents: Schema.optionalKey(ListeningSchema),
  /** The person read once that the app goes on with its window closed (window-close.ts). */
  toldItStays: Schema.optionalKey(Schema.Boolean),
  /** Explicit user opt-out from Codex lockdown (ARCHITECTURE §3.3). Off by default. */
  ownSetup: Schema.optionalKey(Schema.Boolean),
  /** The other tools the person opted out for, each by a yes of its own. */
  ownSetupTools: Schema.optionalKey(OwnSetupToolsSchema),
  /** Optional custom path to the Codex CLI executable. Empty/omitted uses `codex` on PATH. */
  codexPath: Schema.optionalKey(SafeSingleLine(1024)),
  /** Optional model override for Codex runs. Empty/omitted uses Codex's own config or default. */
  codexModel: Schema.optionalKey(SafeSingleLine(200)),
  /** The reasoning effort and speed runs ask for. Omitted, Codex uses its config's or the model's. */
  codexEffort: Schema.optionalKey(SafeSingleLine(40)),
  codexServiceTier: Schema.optionalKey(SafeSingleLine(40)),
  codexAccounts: Schema.optionalKey(
    Schema.Array(CodexAccountSchema).check(Schema.isMaxLength(MAX_SETUPS)),
  ),
  /** The account runs use. Omitted, they use the Codex in the person's own home. */
  codexAccount: Schema.optionalKey(CodexAccountIdSchema),
  /** The colour and the shown details of the Codex in the person's own home. */
  ownCodex: Schema.optionalKey(OwnCodexSchema),
  /** What the person set for each provider's own tool. Only tool-setup-ipc.ts changes it. */
  tools: Schema.optionalKey(ToolSetupsSchema),
  ...setupFields,
}).check(oneAgent);

/** The settings the app runs with, and where it set aside a settings file it could not read. */
export const LoadedSettingsSchema = Schema.Struct({
  settings: SettingsSchema,
  setAside: Schema.optionalKey(Schema.String),
});

/** What Add account made: the account and the settings that list it, or why the home named is none. */
export const CodexAccountAddedSchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("added"),
    id: CodexAccountIdSchema,
    settings: SettingsSchema,
  }),
  Schema.Struct({ kind: Schema.Literal("noFolder") }),
  Schema.Struct({ kind: Schema.Literal("noAccess") }),
  Schema.Struct({ kind: Schema.Literal("inData") }),
  Schema.Struct({ kind: Schema.Literal("shared") }),
  Schema.Struct({ kind: Schema.Literal("tooLong") }),
]);
export type CodexAccountAdded = typeof CodexAccountAddedSchema.Type;
export const parseCodexAccountAdded = Schema.decodeUnknownSync(CodexAccountAddedSchema);

/** One choice the page asks to change. The main process merges it into the saved settings. */
export const SettingsChangeSchema = Schema.Struct({
  ...pickerProviders,
  /** The whole entry of one provider. */
  menuModels: Schema.optionalKey(MenuModelsSchema),
  menu: Schema.optionalKey(Schema.Struct({ provider: MenuProviderSchema, shown: Schema.Boolean })),
  setup: Schema.optionalKey(Schema.Literals([...SETUP_STEPS, "done"])),
  ...whileWorking,
  ...settling,
  ...followingUp,
  ...aiming,
  ...choiceFields,
  piEffort: Schema.optionalKey(PiEffort),
  piModel: Schema.optionalKey(PiModelId),
  openCode: Schema.optionalKey(OpenCodeChoiceSchema),
  cliModel: Schema.optionalKey(CliModelId),
  cliEffort: Schema.optionalKey(Effort),
  /** Null for none. */
  fallback: Schema.optionalKey(Schema.NullOr(FallbackSchema)),
  language: Schema.optionalKey(LanguageSchema),
  appearance: Schema.optionalKey(AppearanceSchema),
  digits: Schema.optionalKey(DigitsSchema),
  activity: Schema.optionalKey(ActivityViewSchema),
  browserLook: Schema.optionalKey(LookSchema),
  ownSetup: Schema.optionalKey(Schema.Boolean),
  /** The whole list. Empty for none. */
  ownSetupTools: Schema.optionalKey(OwnSetupToolsSchema),
  codexPath: Schema.optionalKey(SafeSingleLine(1024)),
  codexModel: Schema.optionalKey(SafeSingleLine(200)),
  codexEffort: Schema.optionalKey(SafeSingleLine(40)),
  codexServiceTier: Schema.optionalKey(SafeSingleLine(40)),
  agentSetup: setupFields.agentSetup,
}).check(oneAgent, setupOfItsModel);

export type { Language };
export type Digits = typeof DigitsSchema.Type;
export type ActivityView = typeof ActivityViewSchema.Type;
export type Appearance = typeof AppearanceSchema.Type;
export type Settings = typeof SettingsSchema.Type;
export type CodexAccount = typeof CodexAccountSchema.Type;
export type CodexAccountAdd = typeof CodexAccountAddSchema.Type;
export type CodexAccountRename = typeof CodexAccountRenameSchema.Type;
export type CodexAccountRemove = typeof CodexAccountRemoveSchema.Type;
/** Why an account stays: Codex uses its folder, or more would go with it than the person read. */
export type AccountStays = "busy" | "changed";
export type CodexAccountRef = typeof CodexAccountRefSchema.Type;
export type CodexAccountColour = typeof CodexAccountColourSchema.Type;
export type CodexAccountDetails = typeof CodexAccountDetailsSchema.Type;
export type SettingsChange = typeof SettingsChangeSchema.Type;
export type LoadedSettings = typeof LoadedSettingsSchema.Type;
export type Direction = "ltr" | "rtl";

/** How the app tells of what waits, as chosen or by default. */
export const noticesOf = (settings: Settings): NoticeMode => settings.notices ?? "banner";
/** Whether a turn keeps the computer awake, as chosen or by default. */
export const keepsAwake = (settings: Settings): boolean => settings.keepAwake ?? true;
/** The days without activity an application settles after, as chosen or by default. */
export const settleDaysOf = (settings: Settings): SettleDays => settings.settleAfterDays ?? 7;
/** The days until a sent application's reminder, as chosen or by default. */
export const followUpDaysOf = (settings: Settings): FollowUpDays => settings.followUpAfterDays ?? 7;

/** How many applications a week the person aims for, or 0. */
export const weeklyGoalOf = (settings: Settings): WeeklyGoal => settings.weeklyGoal ?? 0;

/** Throws when the value is not a whole, known set of settings. */
export const parseSettings = Schema.decodeUnknownSync(SettingsSchema);
export const parseLoadedSettings = Schema.decodeUnknownSync(LoadedSettingsSchema);
export const isSettings = Schema.is(SettingsSchema);

const lookOf = (settings: Settings, account: CodexAccountRef): AccountLook =>
  (account === null
    ? settings.ownCodex
    : settings.codexAccounts?.find(({ id }) => id === account)) ?? {};

/** Whether the person asked to see the email and plan of `account`, or of their own Codex. */
export const showsDetails = (settings: Settings, account: CodexAccountRef): boolean =>
  lookOf(settings, account).showDetails === true;

/** The direction of a language, with or without its digits, as the platform knows it. */
export function directionOf(language: string): Direction {
  return new Intl.Locale(language).getTextInfo().direction === "rtl" ? "rtl" : "ltr";
}

/** The interface language follows the system's (ARCHITECTURE §12.1), or English when none fits. */
export function firstSupportedLanguage(systemLanguages: readonly string[]): Language {
  for (const tag of systemLanguages) {
    const language = languageOfTag(tag);
    if (language !== undefined) return language;
  }
  return SOURCE_LANGUAGE;
}

export function appliedAppearance(appearance: Appearance, systemIsDark: boolean): "light" | "dark" {
  if (appearance !== "system") return appearance;
  return systemIsDark ? "dark" : "light";
}
