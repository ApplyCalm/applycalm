// Which tool stands behind a provider now, and in which home it runs, so an answer kept from before
// a new version, another path or another home is not shown as this one's.
import { createHash } from "node:crypto";
import { realpathSync, statSync } from "node:fs";
import type { ProviderId } from "../shared/providers.ts";
import type { Settings } from "../shared/settings.ts";
import { setupNamed, setupsOf } from "../shared/setups.ts";
import { toolSetupOf } from "../shared/tool-setup.ts";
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
  readonly tools: Pick<ToolReading, "for">;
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
  const env = tools.for(null).placed("codex");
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

/** The home a setup's tool runs in, or undefined for a setup no longer in Settings. */
function homeOf(place: Place, provider: ProviderId, account: string | null) {
  const { searchRoots: roots, data } = place;
  if (account !== null && !setupNamed(place.settings(), account)) return undefined;
  if (provider !== "codex") {
    const tools = place.tools.for(account);
    const env = tools.placed(provider);
    return [
      roots.home,
      (provider === "opencode" ? tools.home(provider) : undefined) ?? roots.dataHome ?? "",
      ...FOLDERS[provider].flatMap((name) => (env[name] ? [`${name}=${env[name]}`] : [])),
    ].join("\n");
  }
  if (account === null) return realHome(ownHome(place));
  const { home } = accountUse(data, place.settings(), account);
  return home === undefined ? undefined : realHome(home);
}

/** The file that says which version of the tool runs. */
function programOf(place: Place, provider: ProviderId, account: string | null) {
  if (provider === "codex") return codexConfig(place, account).binaryPath;
  const path = place.tools.for(account).path(provider);
  const found = findTool(PROVIDERS[provider], place.searchRoots, path);
  if (provider !== "pi") return found?.path;
  // On Windows Node runs a file of Pi's package, and an update can leave the command file as it was.
  const pi = piInstallation(PROVIDERS.pi, place.searchRoots, found);
  return pi?.cli ?? pi?.program;
}

/** What a setup of a `provider` other than Codex is signed in with: its home and its variables. */
function signedInWith(place: Place, provider: ProviderId, account: string | null): string {
  const { variables = [] } = toolSetupOf(place.settings(), account ?? provider);
  // A locked value can't be told from another, so a setup with one stands for itself.
  const locked = variables.some(({ sensitive }) => sensitive) ? account : null;
  return JSON.stringify([homeOf(place, provider, account), variables, locked]);
}

/**
 * `account` of a `provider` other than Codex, and each other setup of it that runs in the same home
 * with the same variables, one of which can be a key.
 */
export function onSameTool(place: Place, provider: ProviderId, account: string | null) {
  const mine = signedInWith(place, provider, account);
  const others = [null, ...setupsOf(place.settings(), provider).map(({ id }) => id)];
  return [
    account,
    ...others.filter((id) => id !== account && signedInWith(place, provider, id) === mine),
  ];
}

/** `account` of a `provider`, and each other setup of it that keeps its sign-in in the same home. */
export function onSameHome(place: Place, provider: ProviderId, account: string | null) {
  const home = homeOf(place, provider, account);
  const others = [null, ...setupsOf(place.settings(), provider).map(({ id }) => id)];
  return [
    account,
    ...others.filter((id) => id !== account && homeOf(place, provider, id) === home),
  ];
}

// The stamps go to a file, and a folder can be a value the person locked, so only a digest goes.
const digest = (text: string) => createHash("sha256").update(text).digest("hex");

export const stampIn =
  (place: Place) =>
  (provider: ProviderId, account: string | null): Stamp | undefined => {
    const home = homeOf(place, provider, account);
    if (home === undefined) return undefined;
    const mark = place.tools.for(account).mark(provider);
    return {
      ...fileAt(programOf(place, provider, account)),
      home: mark === "" ? home : digest(`${home}\n${mark}`),
      folder: digest(home),
      // The home alone tells the accounts of Codex apart (codex-sessions.ts).
      signIn: digest(provider === "codex" ? home : signedInWith(place, provider, account)),
    };
  };
