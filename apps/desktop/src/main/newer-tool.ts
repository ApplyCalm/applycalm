// Whether a newer version of a provider's tool is out, as T3 Code's version advisory. It asks the
// public registry the tool came from, at most once an hour and only for a page that shows tools.
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { Option, Schema } from "effect";
import { choicesOf } from "../shared/choices.ts";
import { accountOfKey, type ProviderId, providerOfKey } from "../shared/providers.ts";
import type { Settings } from "../shared/settings.ts";
import type { NewerAnswer, NewerTool, ShownTool } from "../shared/tool-calls.ts";
import { isMissing } from "./file-errors.ts";
import { pageAt } from "./posting-request.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import {
  findTool,
  isAbsoluteOn,
  isRunnable,
  piInstallation,
  type SearchRoots,
} from "./provider-find.ts";
import { standsAt } from "./system-stand-in.ts";
import { windowsVariable } from "./windows-tools.ts";
import {
  type ClaudeChannel,
  isBehind,
  lineOf,
  sameGeneration,
  type ToolSource,
  toolSource,
} from "./tool-source.ts";

// T3 Code's time for an answer. None holds for no time, as the page then offers to check again.
const FOUND_MS = 60 * 60_000;
// Codex's channel names each file of a release, in about 60,000 characters.
const LONGEST_ANSWER = 1_000_000;

export interface NewerServices {
  readonly searchRoots: SearchRoots;
  readonly installEnv: Readonly<Record<string, string>>;
  readonly settings: () => Settings;
  /** The path the person set for a provider's tool or for a setup they added, if any. */
  readonly pathOf: (id: ProviderId, account: string | null) => string | null;
}

interface Options {
  /** In a test build, the server of this computer that answers in place of every registry. */
  readonly standIn?: string | undefined;
  readonly now?: () => number;
}

const ClaudeSettings = Schema.fromJsonString(
  Schema.Struct({
    autoUpdatesChannel: Schema.optionalKey(Schema.Literals(["latest", "stable"])),
  }),
);

/**
 * The releases Claude Code follows in the person's own terminal, where the command runs, whatever
 * folder a setup has. Undefined when its settings can't be read.
 */
function claudeChannel({ installEnv, searchRoots }: NewerServices): ClaudeChannel | undefined {
  const folder =
    windowsVariable(installEnv, "CLAUDE_CONFIG_DIR") || join(searchRoots.home, ".claude");
  try {
    const text = readFileSync(join(folder, "settings.json"), "utf8");
    const read = Option.getOrUndefined(Schema.decodeUnknownOption(ClaudeSettings)(text));
    return read && (read.autoUpdatesChannel ?? "latest");
  } catch (error) {
    return isMissing(error) ? "latest" : undefined;
  }
}

/** The file that tells who installed a tool: on Windows, Pi's command file starts another one. */
function toldBy(id: ProviderId, path: string, services: NewerServices): string {
  if (id !== "pi") return path;
  const found = { path, foundIn: "path" as const };
  return piInstallation(PROVIDERS.pi, services.searchRoots, found)?.cli ?? path;
}

/** The file behind the links of `path`, or undefined when it went since it was found. */
function realPath(path: string): string | undefined {
  try {
    return realpathSync(path);
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

/** The newest release, null where the registry names none, or that it gave no answer. */
type Release = string | null | typeof NO_ANSWER;
const NO_ANSWER = Symbol("no answer");

interface Answer {
  readonly newest: Promise<Release>;
  until: number;
}

/** Asks each registry for a tool's newest version, and keeps what it said for a while. */
function registries({ standIn, now = Date.now }: Options) {
  const { to } = standsAt(standIn);
  const answers = new Map<string, Answer>();
  return ({ address, read }: ToolSource): Promise<Release> => {
    const had = answers.get(address);
    if (had !== undefined && now() < had.until) return had.newest;
    const ask = async () => {
      const answered = await pageAt(to(address), LONGEST_ANSWER);
      if (answered?.status === 200) return read(answered.page) ?? null;
      return answered?.status === 404 ? null : NO_ANSWER;
    };
    // Another tool of the same registry waits for the question under way.
    const answer: Answer = {
      newest: ask().then((newest) => {
        answer.until = newest === NO_ANSWER ? 0 : now() + FOUND_MS;
        return newest;
      }),
      until: Number.POSITIVE_INFINITY,
    };
    answers.set(address, answer);
    return answer.newest;
  };
}

export interface Newest extends Pick<NewerTool, "version" | "command"> {
  /** The program that brings it, or undefined where ApplyCalm can't start it itself. */
  readonly start: { readonly program: string; readonly args: readonly string[] } | undefined;
}

/** The program a command names, on this computer. Windows starts npm's command files only in a shell. */
function programOf(name: string, { pathDirs, platform }: SearchRoots): string | undefined {
  const file = platform === "win32" ? `${name}.exe` : name;
  const places = isAbsoluteOn(platform, name) ? [name] : pathDirs.map((dir) => join(dir, file));
  return places.find((place) => isRunnable(place, platform));
}

/** What the page hears of `newest`: whether ApplyCalm can run its command, and never the program. */
export const toldNewer = (newest: Newest | "failed" | null): NewerAnswer | null =>
  newest === null || newest === "failed"
    ? newest
    : { version: newest.version, command: newest.command, runs: newest.start !== undefined };

/**
 * Tells whether a newer version of a tool than the page shows is out, or that its registry gave no
 * answer. Null also stands for nothing asked: the choice is off, or nothing tells who installed it.
 */
export function newestTools(services: NewerServices, options: Options = {}) {
  const newestAt = registries(options);
  return async (
    { tool: key, version }: ShownTool,
    /** The path to go by in place of the saved one. */
    path?: string | null,
  ): Promise<Newest | "failed" | null> => {
    const id = providerOfKey(key);
    if (id === undefined || !choicesOf(services.settings()).toolVersions) return null;
    const { searchRoots } = services;
    const saved = path === undefined ? services.pathOf(id, accountOfKey(key)) : path;
    const found = findTool(PROVIDERS[id], searchRoots, saved);
    const real = found === null ? undefined : realPath(toldBy(id, found.path, services));
    if (found === null || real === undefined) return null;
    const source = toolSource({
      id,
      path: found.path,
      real,
      version,
      platform: searchRoots.platform,
      claudeChannel: () => claudeChannel(services),
    });
    if (source === undefined) return null;
    const newest = await newestAt(source);
    if (newest === NO_ANSWER) return "failed";
    if (newest === null || !isBehind(version, newest)) return null;
    // OpenCode's next generation changes its database for good, so ApplyCalm proposes it to no one.
    if (id === "opencode" && !sameGeneration(version, newest)) return null;
    const [name, ...args] = source.command(newest);
    const command = lineOf([name, ...args], searchRoots.platform);
    if (command === undefined) return null;
    const program = programOf(name, searchRoots);
    return { version: newest, command, start: program === undefined ? program : { program, args } };
  };
}

export type NewestTools = ReturnType<typeof newestTools>;
