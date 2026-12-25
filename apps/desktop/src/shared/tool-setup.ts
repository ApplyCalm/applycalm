// What the person sets for a provider's own tool: where it is, the folder it keeps itself in, its
// launch arguments and its variables, as T3 Code's provider settings (ARCHITECTURE §3.3).
import { isSameName, isVariableName, splitArguments } from "@applycalm/harness-bridge/typed";
import { Schema } from "effect";
import { type ProviderId, ProviderIdSchema } from "./providers.ts";
import type { Settings } from "./settings.ts";

const Line = (max: number) =>
  Schema.String.check(Schema.isMaxLength(max), Schema.isPattern(/^[^\0\r\n]*$/));
const Path = Line(1024);
const Arguments = Line(8192);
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

const ToolSetupSchema = Schema.Struct({
  /** Not for Codex, whose path is `codexPath`. */
  path: Schema.optionalKey(Path),
  home: Schema.optionalKey(Path),
  /** The arguments as the person typed them, on one line. */
  args: Schema.optionalKey(Arguments),
  // Any spelling counts as its own name here. Settings no build takes would all be set aside.
  variables: Schema.optionalKey(
    Schema.Array(SavedVariable).check(MOST_VARIABLES, onceEach("linux")),
  ),
});
export type ToolSetup = typeof ToolSetupSchema.Type;

const setup = Schema.optionalKey(ToolSetupSchema);
export const ToolSetupsSchema = Schema.Struct({
  codex: setup,
  claude: setup,
  antigravity: setup,
  opencode: setup,
  grok: setup,
  kiro: setup,
  pi: setup,
});

/** The variable that names each tool's own folder. The others have none ApplyCalm may move. */
export const HOME_VARIABLES: Partial<Readonly<Record<ProviderId, string>>> = {
  codex: "CODEX_HOME",
  claude: "CLAUDE_CONFIG_DIR",
  opencode: "XDG_DATA_HOME",
  grok: "GROK_HOME",
};

/** One provider's fields to save, each whole. An empty one takes the saved one away. */
export const toolChangeOn = (platform: NodeJS.Platform) =>
  Schema.Struct({
    provider: ProviderIdSchema,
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
  });
export type ToolChange = ReturnType<typeof toolChangeOn>["Type"];

/** `path` with the person's home folder in place of a `~` at its start. */
function expanded(path: string, home: string): string {
  const [, rest] = /^~(?:[\\/](.*))?$/u.exec(path) ?? [undefined, null];
  if (rest === null) return path;
  return rest === undefined ? home : `${home}/${rest}`;
}

/** What `given` leaves of a field, in place of the one `saved` before it. */
const after = (given: string | undefined, saved: string | undefined): string | undefined =>
  given === undefined ? saved : given.trim() || undefined;

const withoutSecret = ({ name, sensitive, value = "" }: NamedVariable): SavedVariable =>
  sensitive ? { name, sensitive } : { name, sensitive, value };

/** `settings` after `change`, for a person whose home folder is `home`. */
export function withTool(settings: Settings, change: ToolChange, home: string): Settings {
  const { provider } = change;
  const { tools = {}, codexPath, ...rest } = settings;
  const { [provider]: saved = {}, ...others } = tools;
  const codex = provider === "codex";
  const whole = (path: string | undefined) =>
    path === undefined ? undefined : expanded(path.trim(), home);
  const path = after(whole(change.path), codex ? codexPath : saved.path);
  const folder = after(whole(change.home), saved.home);
  // A space at the end can belong to the last argument, so the line stays as typed.
  const args =
    change.args === undefined ? saved.args : change.args.trim() === "" ? undefined : change.args;
  const variables = change.variables?.map(withoutSecret) ?? saved.variables ?? [];
  const next: ToolSetup = {
    ...(path === undefined || codex ? {} : { path }),
    ...(folder === undefined ? {} : { home: folder }),
    ...(args === undefined ? {} : { args }),
    ...(variables.length === 0 ? {} : { variables }),
  };
  const all = Object.keys(next).length === 0 ? others : { ...others, [provider]: next };
  const codexNow = codex ? path : codexPath;
  return {
    ...rest,
    ...(codexNow === undefined ? {} : { codexPath: codexNow }),
    ...(Object.keys(all).length === 0 ? {} : { tools: all }),
  };
}

/** What the person set for provider `id`, with the path of Codex, which is saved apart. */
export function toolSetupOf({ tools, codexPath }: Settings, id: ProviderId): ToolSetup {
  const saved = tools?.[id] ?? {};
  return id === "codex" && codexPath ? { ...saved, path: codexPath } : saved;
}
