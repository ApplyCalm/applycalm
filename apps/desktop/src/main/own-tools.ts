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
import { type ProviderId, providerOfKey, type ToolKey } from "../shared/providers.ts";
import type { Settings } from "../shared/settings.ts";
import { setupNamed } from "../shared/setups.ts";
import {
  heldBy,
  HOME_VARIABLES,
  type SavedVariable,
  type ToolSetup,
  toolSetupOf,
} from "../shared/tool-setup.ts";
import { AccountRemoved } from "./codex-accounts.ts";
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

const digest = (typed: readonly unknown[]) =>
  createHash("sha256").update(JSON.stringify(typed)).digest("hex");

/**
 * What is set for the tools: as it is at each call, or as it was at one moment. What it reads of a
 * setup the person removed throws `AccountRemoved`, so no tool starts as its provider's own instead.
 */
export interface ToolReading {
  /** Whether the settings hold the setup it reads through. A provider's own is always there. */
  readonly holds: () => boolean;
  /** The tool the person named, or null to look for it. */
  readonly path: (provider: ProviderId) => string | null;
  /** The tool's own folder, where the person named one. */
  readonly home: (provider: ProviderId) => string | undefined;
  /** The environment that says where the tool keeps itself. No other secret is opened for it. */
  readonly placed: (provider: ProviderId) => Env;
  /** The arguments and variables typed for the tool. It throws `SecretUnreadable`. */
  readonly typed: (provider: ProviderId) => Typed;
  /** All the person set that reaches the tool as a variable. It throws `SecretUnreadable`. */
  readonly variables: (provider: ProviderId) => Env;
  /** Whether any are, which opens no secret. */
  readonly anyTyped: (provider: ProviderId) => boolean;
  /** The models the person typed for the tool, which its own list lacks. */
  readonly customModels: (provider: ProviderId) => readonly string[];
  /** Changes with what is typed for the tool, as its answers may. "" while nothing is. */
  readonly mark: (provider: ProviderId) => string;
  /** The same with its folder and its path, which can each lead to another address. */
  readonly startMark: (provider: ProviderId) => string;
  /** Codex's whole environment, before an account's own home. It throws `SecretUnreadable`. */
  readonly codexEnv: () => Env;
  /**
   * The same through the setup `account` of its provider, or the provider's own for null. Every
   * other provider reads as its own.
   */
  readonly for: (account: string | null) => ToolReading;
}

/** The saved fields of the setup `account` of a provider, or of its own for null. */
function fieldsOf({ settings }: Pick<Sources, "settings">, account: string | null) {
  const holds = () => account === null || setupNamed(settings(), account) !== undefined;
  const keyOf = (provider: ProviderId): ToolKey => {
    if (account === null || providerOfKey(account) !== provider) return provider;
    // A removed Codex account has its folder checked before each start (codex-accounts.ts).
    if (provider !== "codex" && !holds()) throw new AccountRemoved();
    return account;
  };
  return {
    holds,
    of: (provider: ProviderId): ToolSetup => toolSetupOf(settings(), keyOf(provider)),
    /** The key the encrypted values of its variables are kept under. */
    held: (provider: ProviderId) => heldBy(settings(), keyOf(provider)),
  };
}

/** What stands for the arguments and variables of a tool, with its encrypted values as `sealed`. */
function markOf({ args, variables }: ToolSetup, sealed: () => unknown): string {
  if (args === undefined && variables === undefined) return "";
  const locked = variables?.some(({ sensitive }) => sensitive) === true;
  return digest([args, variables, locked ? sealed() : {}]);
}

function readingOf(sources: Sources, account: string | null = null): ToolReading {
  const { env, settings, secrets, platform = process.platform } = sources;
  const { holds, of, held } = fieldsOf(sources, account);
  const over = (base: Env, variables: Env) => withVariables(base, variables, platform);
  const isOneOf = (name: string, names: readonly (string | undefined)[]) =>
    names.some((one) => one !== undefined && isSameName(one, name, platform));

  // A setup with no path of its own runs the tool of its provider.
  const path = (provider: ProviderId): string | null =>
    of(provider).path?.trim() || toolSetupOf(settings(), provider).path?.trim() || null;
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
      return secrets.open(held(provider), name);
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
    const valueOf = ({ name, value }: SavedVariable) => value ?? secrets.open(held(provider), name);
    return { args, variables: asRecord(variablesOf(provider), valueOf) };
  };

  const mark = (provider: ProviderId) => markOf(of(provider), () => secrets.of(held(provider)));

  return {
    holds,
    path,
    home,
    placed: (provider) => {
      const said = variablesOf(provider).flatMap((saved) => {
        const value = folderIn(provider, saved);
        return value === undefined ? [] : [[saved.name, value] as const];
      });
      return inHome(provider, over(env, Object.fromEntries(said)));
    },
    typed,
    variables: (provider) => inHome(provider, typed(provider).variables),
    anyTyped: (provider) => of(provider).args !== undefined || of(provider).variables !== undefined,
    customModels: (provider) => (of(provider).models ?? []).map(({ id }) => id),
    mark,
    startMark: (provider) => {
      const all = [mark(provider), home(provider) ?? "", path(provider) ?? ""];
      return all.every((one) => one === "") ? "" : digest(all);
    },
    codexEnv: () => inHome("codex", over(env, typed("codex").variables)),
    for: (other) => readingOf(sources, other),
  };
}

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
