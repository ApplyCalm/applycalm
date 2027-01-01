// What the person sets for a provider's own tool: where it is, the folder it keeps itself in, its
// launch arguments, its variables and the models its own list lacks, as T3 Code's provider settings
// (ARCHITECTURE §3.3).
import { isSameName, isVariableName, splitArguments } from "@applycalm/harness-bridge/typed";
import { Schema } from "effect";
import { type CustomModel, CustomModelsSchema, namesModelOf } from "./custom-models.ts";
import {
  type ProviderId,
  ProviderIdSchema,
  providerOfKey,
  SetupIdSchema,
  type ToolKey,
} from "./providers.ts";
import type { Settings } from "./settings.ts";

export const SafeSingleLine = (max: number) =>
  Schema.String.check(Schema.isMaxLength(max), Schema.isPattern(/^[^\0\r\n]*$/));
/** The longest path of a tool or its folder, with `~` written out. */
export const PLACE_MAX = 1024;
const Path = SafeSingleLine(PLACE_MAX);
const Arguments = SafeSingleLine(8192);
const Name = Schema.String.check(Schema.isMaxLength(128), Schema.makeFilter(isVariableName));
const Value = Schema.String.check(Schema.isMaxLength(32_768), Schema.isPattern(/^[^\0]*$/));

interface NamedVariable {
  readonly name: string;
  readonly sensitive: boolean;
  readonly value?: string;
}
/** Names no two of which are one variable on `platform`. */
const onceEach = (platform: NodeJS.Platform) =>
  Schema.makeFilter((variables: readonly NamedVariable[]) =>
    variables.every(
      ({ name }, index) =>
        variables.findIndex((other) => isSameName(other.name, name, platform)) === index,
    ),
  );
const variable = { name: Name, sensitive: Schema.Boolean, value: Schema.optionalKey(Value) };
/** A sensitive variable has no value here. Its value is in provider-secrets.json, encrypted. */
const SavedVariable = Schema.Struct(variable).check(
  Schema.makeFilter(({ sensitive, value }: NamedVariable) => sensitive === (value === undefined)),
);
export type SavedVariable = typeof SavedVariable.Type;
const MOST_VARIABLES = Schema.isMaxLength(100);

export const ToolSetupSchema = Schema.Struct({
  /** Not for the person's own Codex, whose path is `codexPath`. */
  path: Schema.optionalKey(Path),
  home: Schema.optionalKey(Path),
  /** The arguments as the person typed them, on one line. */
  args: Schema.optionalKey(Arguments),
  // Any spelling counts as its own name here. Settings no build takes would all be set aside.
  variables: Schema.optionalKey(
    Schema.Array(SavedVariable).check(MOST_VARIABLES, onceEach("linux")),
  ),
  /** The models the person typed. The menus show them beside those the tool lists. */
  models: Schema.optionalKey(CustomModelsSchema),
});
export type ToolSetup = typeof ToolSetupSchema.Type;

const each = Schema.optionalKey(ToolSetupSchema);
export const ToolSetupsSchema = Schema.Struct({
  codex: each,
  claude: each,
  antigravity: each,
  opencode: each,
  grok: each,
  kiro: each,
  pi: each,
});

/** The variable that names each tool's own folder. The others have none ApplyCalm may move. */
export const HOME_VARIABLES: Partial<Readonly<Record<ProviderId, string>>> = {
  codex: "CODEX_HOME",
  claude: "CLAUDE_CONFIG_DIR",
  opencode: "XDG_DATA_HOME",
  grok: "GROK_HOME",
};

interface NamedSetup {
  readonly provider: ProviderId;
  readonly setup?: string;
}
const ofItsProvider = Schema.makeFilter(
  ({ provider, setup }: NamedSetup) => setup === undefined || providerOfKey(setup) === provider,
);
const itsModels = Schema.makeFilter(
  ({
    provider,
    models = [],
  }: {
    readonly provider: ProviderId;
    readonly models?: readonly CustomModel[];
  }) => models.every(({ id }) => namesModelOf(provider, id)),
);

/** One setup's fields to save, each whole. An empty one takes the saved one away. */
export const toolChangeOn = (platform: NodeJS.Platform) =>
  Schema.Struct({
    provider: ProviderIdSchema,
    /** The setup the person added, or the provider's own. */
    setup: Schema.optionalKey(SetupIdSchema),
    path: Schema.optionalKey(Path),
    home: Schema.optionalKey(Path),
    args: Schema.optionalKey(
      Arguments.check(Schema.makeFilter((line) => splitArguments(line) !== null)),
    ),
    /** A sensitive one with no value keeps the value saved before. */
    variables: Schema.optionalKey(
      Schema.Array(
        Schema.Struct(variable).check(
          Schema.makeFilter(
            ({ sensitive, value }: NamedVariable) => sensitive || value !== undefined,
          ),
        ),
      ).check(MOST_VARIABLES, onceEach(platform)),
    ),
    models: Schema.optionalKey(CustomModelsSchema),
  }).check(ofItsProvider, itsModels);
export type ToolChange = ReturnType<typeof toolChangeOn>["Type"];

/** Whether `change` is to the typed models alone, which the tool is never told of ahead of a run. */
export const onlyModels = ({ path, home, args, variables, models }: ToolChange): boolean =>
  models !== undefined && [path, home, args, variables].every((field) => field === undefined);

/** `path` with the person's home folder in place of a `~` at its start. */
export function expanded(path: string, home: string): string {
  const [, rest] = /^~(?:[\\/](.*))?$/u.exec(path) ?? [undefined, null];
  if (rest === null) return path;
  return rest === undefined ? home : `${home}/${rest}`;
}

/** Whether a place `change` names is too long to save, for a person whose home folder is `home`. */
export const isTooLong = (change: Pick<ToolChange, "path" | "home">, home: string): boolean =>
  [change.path, change.home].some(
    (path) => path !== undefined && expanded(path.trim(), home).length > PLACE_MAX,
  );

/** What `given` leaves of a field, in place of the one `saved` before it. */
const after = (given: string | undefined, saved: string | undefined): string | undefined =>
  given === undefined ? saved : given.trim() || undefined;

const withoutSecret = ({ name, sensitive, value = "" }: NamedVariable): SavedVariable =>
  sensitive ? { name, sensitive } : { name, sensitive, value };

/** What `saved` is after `change`, for a person whose home folder is `home`. */
function toolAfter(saved: ToolSetup, change: ToolChange, home: string): ToolSetup {
  const whole = (path: string | undefined) =>
    path === undefined ? undefined : expanded(path.trim(), home);
  const path = after(whole(change.path), saved.path);
  const folder = after(whole(change.home), saved.home);
  // A space at the end can belong to the last argument, so the line stays as typed.
  const args =
    change.args === undefined ? saved.args : change.args.trim() === "" ? undefined : change.args;
  const variables = change.variables?.map(withoutSecret) ?? saved.variables ?? [];
  const models = change.models ?? saved.models ?? [];
  return {
    ...(path === undefined ? {} : { path }),
    ...(folder === undefined ? {} : { home: folder }),
    ...(args === undefined ? {} : { args }),
    ...(variables.length === 0 ? {} : { variables }),
    ...(models.length === 0 ? {} : { models }),
  };
}

const isEmpty = (fields: object) => Object.keys(fields).length === 0;

/** `settings` with `next` as all that is set for provider `id`'s own tool. */
function withOwn(settings: Settings, id: ProviderId, next: ToolSetup): Settings {
  const { tools: { [id]: _saved, ...others } = {}, codexPath: _path, ...rest } = settings;
  const { path, ...fields } = next;
  const codexNow = id === "codex" ? path : settings.codexPath;
  const mine = id === "codex" ? fields : next;
  const all = isEmpty(mine) ? others : { ...others, [id]: mine };
  return {
    ...rest,
    ...(codexNow === undefined ? {} : { codexPath: codexNow }),
    ...(isEmpty(all) ? {} : { tools: all }),
  };
}

/** `settings` with `next` as all that is set for the tool of the setup `id` the person added. */
function withAdded(settings: Settings, id: string, next: ToolSetup): Settings {
  const { codexAccounts, setups } = settings;
  if (codexAccounts?.some((account) => account.id === id)) {
    const { home: _own, ...tool } = next;
    return {
      ...settings,
      // One with nothing left of its own is still not what Codex has.
      codexAccounts: codexAccounts.map((one) => (one.id === id ? { ...one, tool } : one)),
    };
  }
  if (!setups?.some((setup) => setup.id === id)) throw new Error("Settings lists no such setup.");
  const changed = setups.map((setup) => {
    if (setup.id !== id) return setup;
    const { tool: _saved, ...rest } = setup;
    return isEmpty(next) ? rest : { ...rest, tool: next };
  });
  return { ...settings, setups: changed };
}

/** `settings` after `change`, for a person whose home folder is `home`. */
export function withTool(settings: Settings, change: ToolChange, home: string): Settings {
  const { provider, setup } = change;
  const next = toolAfter(toolSetupOf(settings, setup ?? provider), change, home);
  return setup === undefined ? withOwn(settings, provider, next) : withAdded(settings, setup, next);
}

/**
 * The key whose fields the tool of `key` starts with. A Codex account goes with Codex's own until
 * the person types one for it, as every account did before accounts had fields.
 */
export function heldBy({ codexAccounts }: Pick<Settings, "codexAccounts">, key: ToolKey): ToolKey {
  if (key === "codex" || providerOfKey(key) !== "codex") return key;
  return codexAccounts?.find(({ id }) => id === key)?.tool === undefined ? "codex" : key;
}

/** What the person set for the tool of `key`, with the path of Codex, which is saved apart. */
export function toolSetupOf(settings: Settings, key: ToolKey): ToolSetup {
  const { tools, codexPath, codexAccounts, setups } = settings;
  if (key === "codex") return { ...tools?.codex, ...(codexPath ? { path: codexPath } : {}) };
  const provider = providerOfKey(key);
  if (provider === key) return tools?.[provider] ?? {};
  if (provider !== "codex") return setups?.find(({ id }) => id === key)?.tool ?? {};
  if (heldBy(settings, key) === key) return codexAccounts?.find(({ id }) => id === key)?.tool ?? {};
  const { home: _own, ...followed } = tools?.codex ?? {};
  return followed;
}
