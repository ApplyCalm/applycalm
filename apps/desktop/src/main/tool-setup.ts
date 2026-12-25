// Saves what the person sets for a provider's own tool, and says what of it can't work here.
import { statSync } from "node:fs";
import { isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { ProviderId } from "../shared/providers.ts";
import type { ToolCheck, ToolSaved } from "../shared/tool-calls.ts";
import { type ToolChange, withTool } from "../shared/tool-setup.ts";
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

/** The encrypted values after `change`, or undefined where the system encrypts nothing. */
function sealedAfter(secrets: ToolSecrets, change: ToolChange): Sealed | undefined {
  const before = secrets.of(change.provider);
  if (change.variables === undefined) return before;
  const after: Record<string, string> = {};
  for (const { name, sensitive, value } of change.variables) {
    if (!sensitive) continue;
    const kept = value === undefined ? before[name] : undefined;
    if (value !== undefined) {
      if (!secrets.available()) return undefined;
      after[name] = secrets.encrypt(value);
    } else if (kept !== undefined) after[name] = kept;
  }
  return after;
}

/** What of the saved fields the account behind the provider can hang on. */
const accountOf = ({ settings, secrets }: ToolSetupServices, provider: ProviderId): string => {
  const { home, variables } = settings().tools?.[provider] ?? {};
  return JSON.stringify([home, variables, secrets.of(provider)]);
};

/** Another folder or another key can put another account behind the provider. */
async function otherAccount(services: ToolSetupServices, provider: ProviderId): Promise<void> {
  if (provider === "codex") await forgetDetails(services, null);
  if (provider === "codex" || isCliProvider(provider)) await services.signInChanged(provider);
}

/** Saves `change`. The values go first, so the settings never name one that was not kept. */
export async function saveTool(
  services: ToolSetupServices,
  change: ToolChange,
): Promise<ToolSaved> {
  const { secrets, settings, editSettings, cliCatalog, searchRoots } = services;
  const { provider } = change;
  const before = secrets.of(provider);
  const was = accountOf(services, provider);
  const after = sealedAfter(secrets, change);
  if (after === undefined) return { kind: "noEncryption" };
  await secrets.set(provider, { ...before, ...after });
  try {
    await editSettings((current) => withTool(current, change, searchRoots.home));
  } catch (error) {
    await secrets.set(provider, before);
    throw error;
  }
  await secrets.set(provider, after);
  if (isCliProvider(provider)) cliCatalog.setAnew(provider);
  if (accountOf(services, provider) !== was) await otherAccount(services, provider);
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
