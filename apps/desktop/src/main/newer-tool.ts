// Whether a newer version of a provider's tool is out, as T3 Code's version advisory. It asks the
// public registry the tool came from, at most once an hour and only for a page that shows tools.
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { Option, Schema } from "effect";
import { choicesOf } from "../shared/choices.ts";
import { accountOfKey, type ProviderId, providerOfKey } from "../shared/providers.ts";
import type { Settings } from "../shared/settings.ts";
import type { NewerTool, ShownTool } from "../shared/tool-calls.ts";
import { isMissing } from "./file-errors.ts";
import { pageAt } from "./posting-request.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { findTool, type SearchRoots } from "./provider-find.ts";
import { standsAt } from "./system-stand-in.ts";
import {
  type ClaudeChannel,
  isBehind,
  sameGeneration,
  type ToolSource,
  toolSource,
} from "./tool-source.ts";

// T3 Code's times: a version holds for an hour, and no answer for a minute.
const FOUND_MS = 60 * 60_000;
const MISSING_MS = 60_000;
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

/** The releases Claude Code follows here, or undefined when its settings can't be read. */
function claudeChannel({ installEnv, searchRoots }: NewerServices): ClaudeChannel | undefined {
  const folder = installEnv["CLAUDE_CONFIG_DIR"] ?? join(searchRoots.home, ".claude");
  try {
    const text = readFileSync(join(folder, "settings.json"), "utf8");
    const read = Option.getOrUndefined(Schema.decodeUnknownOption(ClaudeSettings)(text));
    return read && (read.autoUpdatesChannel ?? "latest");
  } catch (error) {
    return isMissing(error) ? "latest" : undefined;
  }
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

interface Answer {
  readonly newest: Promise<string | undefined>;
  until: number;
}

/** Asks each registry for a tool's newest version, and keeps what it said for a while. */
function registries({ standIn, now = Date.now }: Options) {
  const { to } = standsAt(standIn);
  const answers = new Map<string, Answer>();
  return ({ address, read }: ToolSource): Promise<string | undefined> => {
    const had = answers.get(address);
    if (had !== undefined && now() < had.until) return had.newest;
    const ask = async () => {
      const answered = await pageAt(to(address), LONGEST_ANSWER);
      return answered?.status === 200 ? read(answered.page) : undefined;
    };
    // Another tool of the same registry waits for the question under way.
    const answer: Answer = {
      newest: ask().then((newest) => {
        answer.until = now() + (newest === undefined ? MISSING_MS : FOUND_MS);
        return newest;
      }),
      until: Number.POSITIVE_INFINITY,
    };
    answers.set(address, answer);
    return answer.newest;
  };
}

/**
 * Tells whether a newer version of a tool than the page shows is out. Null also stands for no
 * answer: the choice is off, no registry answered, or nothing tells who installed the tool.
 */
export function newerTools(services: NewerServices, options: Options = {}) {
  const newestAt = registries(options);
  return async ({ tool: key, version }: ShownTool): Promise<NewerTool | null> => {
    const id = providerOfKey(key);
    if (id === undefined || !choicesOf(services.settings()).toolVersions) return null;
    const { searchRoots } = services;
    const found = findTool(PROVIDERS[id], searchRoots, services.pathOf(id, accountOfKey(key)));
    const real = found === null ? undefined : realPath(found.path);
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
    if (newest === undefined || !isBehind(version, newest)) return null;
    // OpenCode's next generation changes its database for good, so ApplyCalm proposes it to no one.
    if (id === "opencode" && !sameGeneration(version, newest)) return null;
    return { version: newest, command: source.command };
  };
}
