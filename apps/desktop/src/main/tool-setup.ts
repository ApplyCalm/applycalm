// Saves what the person sets for a provider's own tool, and says what of it can't work here.
import { statSync } from "node:fs";
import { isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { ProviderId } from "../shared/providers.ts";
import type { ToolCheck, ToolSaved } from "../shared/tool-calls.ts";
import { type SavedVariable, type ToolChange, withTool } from "../shared/tool-setup.ts";
import type { CliCatalogs } from "./cli-catalog.ts";
import { forgetDetails } from "./codex-sessions.ts";
import { isFileError } from "./file-errors.ts";
import type { SignInChanged } from "./limit-sign-ins.ts";
import type { OwnTools } from "./own-tools.ts";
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

/**
 * The encrypted values once `variables` are saved in place of the `saved` ones, or undefined where
 * the system encrypts nothing.
 */
function sealedAfter(
  { secrets }: ToolSetupServices,
  provider: ProviderId,
  variables: Variables,
  saved: readonly SavedVariable[],
): Sealed | undefined {
  const before = secrets.of(provider) ?? {};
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
    const kept = before[name];
    if (kept !== undefined) after[name] = kept;
  }
  return after;
}

/** What of the saved fields the account behind the provider can hang on. */
const accountOf = ({ settings, secrets }: ToolSetupServices, provider: ProviderId) => {
  const { home, args, variables } = settings().tools?.[provider] ?? {};
  return { home, typed: JSON.stringify([args, variables, secrets.of(provider)]) };
};

/**
 * Another folder, key or argument can put another account behind the provider. The folder is the
 * person's own Codex's alone, and what is `typed` goes to each account that was added too.
 */
async function otherAccount(
  services: ToolSetupServices,
  provider: ProviderId,
  typed: boolean,
): Promise<void> {
  if (isCliProvider(provider)) await services.signInChanged(provider);
  if (provider !== "codex") return;
  const added = typed ? (services.settings().codexAccounts ?? []) : [];
  for (const account of [null, ...added.map(({ id }) => id)]) {
    await forgetDetails(services, account);
    await services.signInChanged("codex", ...(account === null ? [] : [account]));
  }
}

/**
 * Saves `change`. The values go first, so the settings never name one that was not kept. A provider
 * with no locked value leaves the file of all the values alone.
 */
export async function saveTool(
  services: ToolSetupServices,
  change: ToolChange,
): Promise<ToolSaved> {
  const { secrets, settings, editSettings, cliCatalog, searchRoots } = services;
  const { provider } = change;
  const saved = settings().tools?.[provider]?.variables ?? [];
  const was = accountOf(services, provider);
  const save = (stand?: () => void) =>
    editSettings((current) => withTool(current, change, searchRoots.home), stand);
  const { variables } = change;
  if (variables !== undefined && [...saved, ...variables].some(({ sensitive }) => sensitive)) {
    const after = sealedAfter(services, provider, variables, saved);
    if (after === undefined) return { kind: "noEncryption" };
    await secrets.set(provider, after, save);
  } else {
    await save();
    await secrets.settle();
  }
  if (isCliProvider(provider)) cliCatalog.setAnew(provider);
  const now = accountOf(services, provider);
  const typed = now.typed !== was.typed;
  if (typed || now.home !== was.home) await otherAccount(services, provider, typed);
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

function pathFault({ tools, searchRoots }: ToolSetupServices, provider: ProviderId) {
  const path = tools.path(provider);
  if (path === null || findTool(PROVIDERS[provider], searchRoots, path) !== null) return {};
  return { path: kindAt(path) === "file" ? ("notRunnable" as const) : ("noFile" as const) };
}

function homeFault({ tools, searchRoots }: ToolSetupServices, provider: ProviderId) {
  const home = tools.home(provider);
  if (home === undefined) return {};
  if (!isAbsoluteOn(searchRoots.platform, home)) return { home: "notWhole" as const };
  const kind = kindAt(home);
  if (kind === "file") return { home: "notFolder" as const };
  // The other tools make the folder at their first sign-in. Codex refuses one that is not there.
  return kind === undefined && provider === "codex" ? { home: "noFolder" as const } : {};
}

export function checkTool(services: ToolSetupServices, provider: ProviderId): ToolCheck {
  const { settings, secrets } = services;
  const saved = settings().tools?.[provider]?.variables ?? [];
  const unreadable = saved.filter(({ name, sensitive }) => {
    if (!sensitive) return false;
    try {
      secrets.open(provider, name);
      return false;
    } catch (error) {
      if (error instanceof SecretUnreadable) return true;
      throw error;
    }
  });
  return {
    ...pathFault(services, provider),
    ...homeFault(services, provider),
    unreadable: unreadable.map(({ name }) => name),
    encrypts: secrets.available(),
  };
}
