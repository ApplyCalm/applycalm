// Which tool stands behind a provider now, and in which home it runs, so an answer kept from before
// a new version, another path or another home is not shown as this one's.
import { realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import type { ProviderId } from "../shared/providers.ts";
import type { CodexAccountRef, Settings } from "../shared/settings.ts";
import { accountUse } from "./codex-accounts.ts";
import { codexConfig } from "./codex-overview.ts";
import { isFileError } from "./file-errors.ts";
import type { Stamp } from "./known-providers.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { findTool, type SearchRoots } from "./provider-find.ts";

export interface Place {
  readonly data: string;
  readonly searchRoots: SearchRoots;
  readonly codexEnv: Readonly<Record<string, string>>;
  readonly settings: () => Settings;
}

const NO_TOOL = { tool: null, changed: 0, size: 0 };

/** The file `path` leads to. A new version changes it, or the file a link names. */
function fileAt(path: string | null | undefined): Omit<Stamp, "home"> {
  if (!path) return NO_TOOL;
  try {
    const tool = realpathSync(path);
    const { mtimeMs, size } = statSync(tool);
    return { tool, changed: mtimeMs, size };
  } catch (error) {
    // An update can take the tool away for a moment.
    if (isFileError(error)) return NO_TOOL;
    throw error;
  }
}

/** A Codex home by its real path, so two names of one folder are one home. */
function realHome(path: string): string {
  try {
    return realpathSync(path);
  } catch (error) {
    // Codex makes its own home at the first sign-in.
    if (isFileError(error)) return path;
    throw error;
  }
}

// Where each tool's vendor keeps the sign-in, beside a folder variable of the tool's own.
const PERSON = ["HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA"];

/** The variables that reach each tool and lead it to its sign-in. Pi's own home is ApplyCalm's. */
const FOLDERS: Record<Exclude<ProviderId, "codex">, readonly string[]> = {
  claude: [...PERSON, "CLAUDE_CONFIG_DIR"],
  antigravity: PERSON,
  grok: [...PERSON, "GROK_HOME"],
  kiro: PERSON,
  opencode: [],
  pi: [],
};

/** The home a provider's tool runs in, or undefined for a Codex account no longer in Settings. */
function homeOf(place: Place, provider: ProviderId, account: CodexAccountRef) {
  const { searchRoots: roots, codexEnv, data } = place;
  if (provider !== "codex")
    return [
      roots.home,
      roots.dataHome ?? "",
      ...FOLDERS[provider].flatMap((name) => (codexEnv[name] ? [`${name}=${codexEnv[name]}`] : [])),
    ].join("\n");
  if (account === null) return realHome(codexEnv["CODEX_HOME"] || join(roots.home, ".codex"));
  const settings = place.settings();
  if (!settings.codexAccounts?.some(({ id }) => id === account)) return undefined;
  const { home } = accountUse(data, settings, account);
  return home === undefined ? undefined : realHome(home);
}

export const stampIn =
  (place: Place) =>
  (provider: ProviderId, account: CodexAccountRef): Stamp | undefined => {
    const home = homeOf(place, provider, account);
    if (home === undefined) return undefined;
    const path =
      provider === "codex"
        ? codexConfig(place).binaryPath
        : findTool(PROVIDERS[provider], place.searchRoots, null)?.path;
    return { ...fileAt(path), home };
  };
