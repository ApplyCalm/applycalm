// Which tool stands behind a provider now, and in which home it runs, so an answer kept from before
// a new version, another path or another home is not shown as this one's.
import { createHash } from "node:crypto";
import { realpathSync, statSync } from "node:fs";
import type { ProviderId } from "../shared/providers.ts";
import type { CodexAccountRef, Settings } from "../shared/settings.ts";
import { accountUse } from "./codex-accounts.ts";
import { codexConfig } from "./codex-overview.ts";
import { homePath, UnusableHome } from "./codex-sessions.ts";
import { isFileError } from "./file-errors.ts";
import type { Stamp } from "./known-providers.ts";
import type { ToolReading } from "./own-tools.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { findTool, piInstallation, type SearchRoots } from "./provider-find.ts";

export interface Place {
  readonly data: string;
  readonly searchRoots: SearchRoots;
  readonly tools: Pick<ToolReading, "path" | "home" | "placed" | "mark">;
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

/** The home Codex takes by itself, or the name of one that Codex cannot use. */
function ownHome({ searchRoots, tools }: Place): string {
  const env = tools.placed("codex");
  try {
    return homePath(env, searchRoots.platform);
  } catch (error) {
    if (error instanceof UnusableHome) return env["CODEX_HOME"] ?? "";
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
  const { searchRoots: roots, tools, data } = place;
  if (provider !== "codex") {
    const env = tools.placed(provider);
    return [
      roots.home,
      (provider === "opencode" ? tools.home(provider) : undefined) ?? roots.dataHome ?? "",
      ...FOLDERS[provider].flatMap((name) => (env[name] ? [`${name}=${env[name]}`] : [])),
    ].join("\n");
  }
  if (account === null) return realHome(ownHome(place));
  const settings = place.settings();
  if (!settings.codexAccounts?.some(({ id }) => id === account)) return undefined;
  const { home } = accountUse(data, settings, account);
  return home === undefined ? undefined : realHome(home);
}

/** The file that says which version of the tool runs. */
function programOf(place: Place, provider: ProviderId): string | null | undefined {
  if (provider === "codex") return codexConfig(place).binaryPath;
  const found = findTool(PROVIDERS[provider], place.searchRoots, place.tools.path(provider));
  if (provider !== "pi") return found?.path;
  // On Windows Node runs a file of Pi's package, and an update can leave the command file as it was.
  const pi = piInstallation(PROVIDERS.pi, place.searchRoots, found);
  return pi?.cli ?? pi?.program;
}

export const stampIn =
  (place: Place) =>
  (provider: ProviderId, account: CodexAccountRef): Stamp | undefined => {
    const home = homeOf(place, provider, account);
    if (home === undefined) return undefined;
    const mark = place.tools.mark(provider);
    // The stamps go to a file, and a folder can be a value the person locked, so only a digest goes.
    const about = () => createHash("sha256").update(`${home}\n${mark}`).digest("hex");
    return {
      ...fileAt(programOf(place, provider)),
      home: mark === "" ? home : about(),
    };
  };
