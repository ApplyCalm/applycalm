// What each provider's tool starts with: the computer's own environment, and over it what the
// person set for the tool in Settings (ARCHITECTURE §3.3). Read anew for each start, and once for
// all that a turn does with it.
import { createHash } from "node:crypto";
import {
  isSameName,
  splitArguments,
  type Typed,
  withVariables,
} from "@applycalm/harness-bridge/typed";
import type { ProviderId } from "../shared/providers.ts";
import type { Settings } from "../shared/settings.ts";
import { HOME_VARIABLES, type SavedVariable, type ToolSetup } from "../shared/tool-setup.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { type SecretValues, SecretUnreadable, type ToolSecrets } from "./tool-secrets.ts";

type Env = Readonly<Record<string, string>>;

interface Sources {
  /** The app's own environment, without the keys kept for Pi. */
  readonly env: Env;
  readonly settings: () => Settings;
  readonly secrets: SecretValues;
  /** This computer's, which decides when two names are one variable. */
  readonly platform?: NodeJS.Platform;
}

// Each names a folder a tool may keep its sign-in in.
const FOLDERS = ["HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA"];

const asRecord = (variables: readonly SavedVariable[], valueOf: (saved: SavedVariable) => string) =>
  Object.fromEntries(variables.map((saved) => [saved.name, valueOf(saved)]));

function readingOf({ env, settings, secrets, platform = process.platform }: Sources) {
  const over = (base: Env, variables: Env) => withVariables(base, variables, platform);
  const isOneOf = (name: string, names: readonly (string | undefined)[]) =>
    names.some((one) => one !== undefined && isSameName(one, name, platform));
  const of = (provider: ProviderId): ToolSetup => settings().tools?.[provider] ?? {};

  const path = (provider: ProviderId): string | null =>
    (provider === "codex" ? settings().codexPath?.trim() : of(provider).path) || null;
  const home = (provider: ProviderId) => of(provider).home;

  /** The variables that go to the tool. The field for its folder takes the place of a variable. */
  const variablesOf = (provider: ProviderId) => {
    const { variables = [], home: folder } = of(provider);
    const named = folder === undefined ? undefined : HOME_VARIABLES[provider];
    return variables.filter(({ name }) => !isOneOf(name, [named]));
  };

  /** The value of a variable that names a folder. A start says when a saved one is unreadable. */
  const folderIn = (provider: ProviderId, { name, sensitive, value }: SavedVariable) => {
    if (!sensitive) return value;
    if (!isOneOf(name, [HOME_VARIABLES[provider], ...FOLDERS])) return undefined;
    try {
      return secrets.open(provider, name);
    } catch (error) {
      if (error instanceof SecretUnreadable) return undefined;
      throw error;
    }
  };

  const inHome = (provider: ProviderId, base: Env): Env => {
    const [folder, name] = [home(provider), HOME_VARIABLES[provider]];
    return folder === undefined || name === undefined ? base : over(base, { [name]: folder });
  };

  const typed = (provider: ProviderId): Typed => {
    const args = splitArguments(of(provider).args ?? "");
    if (args === null) throw new Error("The launch arguments leave a quote open.");
    const valueOf = ({ name, value }: SavedVariable) => value ?? secrets.open(provider, name);
    return { args, variables: asRecord(variablesOf(provider), valueOf) };
  };

  return {
    /** The tool the person named, or null to look for it. */
    path,
    /** The tool's own folder, where the person named one. */
    home,
    /** The environment that says where the tool keeps itself. No other secret is opened for it. */
    placed: (provider: ProviderId): Env => {
      const said = variablesOf(provider).flatMap((saved) => {
        const value = folderIn(provider, saved);
        return value === undefined ? [] : [[saved.name, value] as const];
      });
      return inHome(provider, over(env, Object.fromEntries(said)));
    },
    /** The arguments and variables typed for the tool. It throws `SecretUnreadable`. */
    typed,
    /** All the person set that reaches the tool as a variable. It throws `SecretUnreadable`. */
    variables: (provider: ProviderId): Env => inHome(provider, typed(provider).variables),
    /** Whether any are, which opens no secret. */
    anyTyped: (provider: ProviderId) =>
      of(provider).args !== undefined || of(provider).variables !== undefined,
    /** Changes with what is typed for the tool, as its answers may. "" while nothing is. */
    mark: (provider: ProviderId): string => {
      const { args, variables } = of(provider);
      if (args === undefined && variables === undefined) return "";
      const locked = variables?.some(({ sensitive }) => sensitive) === true;
      const typedNow = JSON.stringify([args, variables, locked ? secrets.of(provider) : {}]);
      return createHash("sha256").update(typedNow).digest("hex");
    },
    /** The whole environment of the Codex in the person's own home. It throws `SecretUnreadable`. */
    codexEnv: (): Env => inHome("codex", over(env, typed("codex").variables)),
  };
}

/** What is set for the tools: as it is at each call, or as it was at one moment. */
export type ToolReading = ReturnType<typeof readingOf>;

export function ownTools(
  sources: Sources & { readonly secrets: SecretValues & Pick<ToolSecrets, "now"> },
) {
  return {
    ...readingOf(sources),
    /** The saves of these fields, so a sign-in pressed while one is written waits for it. */
    saving: oneAtATime(),
    /** All of it as it is now, which a later save leaves as it is. */
    now: (): ToolReading => {
      const settings = sources.settings();
      return readingOf({ ...sources, settings: () => settings, secrets: sources.secrets.now() });
    },
  };
}

export type OwnTools = ReturnType<typeof ownTools>;
