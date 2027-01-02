// Saves what the person sets for a provider's own tool, and says what of it can't work here.
import { statSync } from "node:fs";
import { isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import { accountOfKey, type ProviderId, providerOfKey, type ToolKey } from "../shared/providers.ts";
import { withoutLevels } from "../shared/model-levels.ts";
import type { Settings } from "../shared/settings.ts";
import type { ToolCheck, ToolSaved } from "../shared/tool-calls.ts";
import {
  heldBy,
  isTooLong,
  onlyModels,
  type SavedVariable,
  type ToolChange,
  toolSetupOf,
  withTool,
} from "../shared/tool-setup.ts";
import type { CliCatalogs } from "./cli-catalog.ts";
import { forgetDetails } from "./codex-sessions.ts";
import { isFileError } from "./file-errors.ts";
import type { SignInChanged } from "./limit-sign-ins.ts";
import type { OwnTools, ToolReading } from "./own-tools.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { findTool, isAbsoluteOn, type SearchRoots } from "./provider-find.ts";
import type { SettingsKeeper } from "./settings-store.ts";
import { SecretUnreadable, type ToolSecrets } from "./tool-secrets.ts";

export interface ToolSetupServices {
  readonly data: string;
  readonly searchRoots: SearchRoots;
  readonly settings: SettingsKeeper["current"];
  readonly editSettings: SettingsKeeper["edit"];
  readonly secrets: ToolSecrets;
  readonly tools: OwnTools;
  readonly cliCatalog: Pick<CliCatalogs, "setAnew">;
  readonly signInChanged: SignInChanged;
}

type Sealed = Readonly<Record<string, string>>;

type Variables = NonNullable<ToolChange["variables"]>;

/** What is saved for the tool of `key`, and its encrypted values. */
const kept = ({ secrets }: ToolSetupServices, settings: Settings, key: ToolKey) => ({
  tool: toolSetupOf(settings, key),
  sealed: secrets.of(heldBy(settings, key)),
});

/**
 * The encrypted values once `variables` are saved in place of the `saved` ones, or undefined where
 * the system encrypts nothing.
 */
function sealedAfter(
  { secrets }: ToolSetupServices,
  before: Sealed,
  variables: Variables,
  saved: readonly SavedVariable[],
): Sealed | undefined {
  const after: Record<string, string> = {};
  for (const { name, sensitive, value } of variables) {
    if (!sensitive) continue;
    if (value !== undefined) {
      if (!secrets.available()) return undefined;
      after[name] = secrets.encrypt(value);
      continue;
    }
    // The page sent the name before it heard that a save took it away.
    if (!saved.some((one) => one.sensitive && one.name === name))
      throw new Error("No value is saved for a locked variable that was sent without one.");
    const same = before[name];
    if (same !== undefined) after[name] = same;
  }
  return after;
}

/** What of the saved fields the account behind the tool of `key` can hang on. */
const accountOf = (services: ToolSetupServices, key: ToolKey) => {
  const { tool, sealed } = kept(services, services.settings(), key);
  return { home: tool.home, typed: JSON.stringify([tool.args, tool.variables, sealed]) };
};

/** The added Codex accounts that start with what Codex's own fields say. */
const following = (settings: Settings) =>
  (settings.codexAccounts ?? []).filter(({ tool }) => tool === undefined).map(({ id }) => id);

/**
 * Another folder, key or argument can put another account behind the setup. The folder is the
 * person's own Codex's alone, and what is `typed` for it goes to each account with no fields too.
 */
async function otherAccount(
  services: ToolSetupServices,
  { provider, setup }: Pick<ToolChange, "provider" | "setup">,
  typed: boolean,
): Promise<void> {
  const own = setup ?? null;
  if (isCliProvider(provider)) await services.signInChanged(provider, own);
  if (provider !== "codex") return;
  const added = typed && own === null ? following(services.settings()) : [];
  for (const account of [own, ...added]) {
    await forgetDetails(services, account);
    await services.signInChanged("codex", ...(account === null ? [] : [account]));
  }
}

/**
 * Saves `change`, to a setup that `adding` puts in the settings with it. The values go first, so
 * the settings never name one that was not kept. A provider with no locked value leaves the file of
 * all the values alone.
 */
export async function saveTool(
  services: ToolSetupServices,
  change: ToolChange,
  adding: (current: Settings) => Settings = (current) => current,
): Promise<ToolSaved> {
  const { secrets, settings, editSettings, cliCatalog, searchRoots } = services;
  if (isTooLong(change, searchRoots.home)) return { kind: "tooLong" };
  const { provider, setup } = change;
  const key = setup ?? provider;
  // A setup the change adds has nothing saved, where one not there yet would read as Codex's own.
  const before = adding(settings());
  const { tool, sealed } = kept(services, before, key);
  const saved = tool.variables ?? [];
  const was = accountOf(services, key);
  const save = (stand?: () => void) =>
    editSettings((current) => {
      const next = withTool(adding(current), change, searchRoots.home);
      const listed = (of: Settings) => (toolSetupOf(of, key).models ?? []).map(({ id }) => id);
      const left = new Set(listed(next));
      return withoutLevels(
        next,
        key,
        listed(current).filter((id) => !left.has(id)),
      );
    }, stand);
  // The first field of a Codex account takes the others along from what it went with, locked ones too.
  const variables = change.variables ?? (heldBy(before, key) === key ? undefined : saved);
  if (variables !== undefined && [...saved, ...variables].some(({ sensitive }) => sensitive)) {
    const after = sealedAfter(services, sealed ?? {}, variables, saved);
    if (after === undefined) return { kind: "noEncryption" };
    await secrets.set(key, after, save);
  } else {
    await save();
    await secrets.settle();
  }
  if (isCliProvider(provider) && !onlyModels(change)) cliCatalog.setAnew(key);
  const now = accountOf(services, key);
  const typed = now.typed !== was.typed;
  if (typed || now.home !== was.home) await otherAccount(services, change, typed);
  return { kind: "saved", settings: settings() };
}

const kindAt = (path: string): "file" | "folder" | undefined => {
  try {
    return statSync(path).isDirectory() ? "folder" : "file";
  } catch (error) {
    if (isFileError(error)) return undefined;
    throw error;
  }
};

type Looking = Pick<ToolSetupServices, "searchRoots"> & { readonly tools: ToolReading };

function pathFault({ tools, searchRoots }: Looking, provider: ProviderId) {
  const path = tools.path(provider);
  if (path === null || findTool(PROVIDERS[provider], searchRoots, path) !== null) return {};
  return { path: kindAt(path) === "file" ? ("notRunnable" as const) : ("noFile" as const) };
}

function homeFault({ tools, searchRoots }: Looking, provider: ProviderId) {
  const home = tools.home(provider);
  if (home === undefined) return {};
  if (!isAbsoluteOn(searchRoots.platform, home)) return { home: "notWhole" as const };
  const kind = kindAt(home);
  if (kind === "file") return { home: "notFolder" as const };
  // The other tools make the folder at their first sign-in. Codex refuses one that is not there.
  return kind === undefined && provider === "codex" ? { home: "noFolder" as const } : {};
}

/** What of the fields saved for the setup of `key` can't work here. */
export async function checkTool(services: ToolSetupServices, key: ToolKey): Promise<ToolCheck> {
  const { settings, secrets, searchRoots } = services;
  const provider = providerOfKey(key);
  if (provider === undefined) throw new Error("No provider is behind this setup.");
  const looking = { searchRoots, tools: services.tools.for(accountOfKey(key)) };
  const saved = toolSetupOf(settings(), key).variables ?? [];
  const unreadable = saved.filter(({ name, sensitive }) => {
    if (!sensitive) return false;
    try {
      secrets.open(heldBy(settings(), key), name);
      return false;
    } catch (error) {
      if (error instanceof SecretUnreadable) return true;
      throw error;
    }
  });
  return {
    ...pathFault(looking, provider),
    ...homeFault(looking, provider),
    unreadable: unreadable.map(({ name }) => name),
    // Looking at this must not have the system ask for the key store's password. A locked value that
    // is saved still does, as the page starts the tool with it to ask its version.
    encrypts: await secrets.there(),
  };
}
