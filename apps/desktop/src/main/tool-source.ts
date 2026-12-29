// Who installed a provider's tool, read from its path as T3 Code reads it (maintenanceResolver.ts):
// where its newest version is asked for, and the command that updates it. An unsure case has none.
import { Option, Schema } from "effect";
import type { ProviderId } from "../shared/providers.ts";

/** The releases Claude Code follows, as its own settings name them. */
export type ClaudeChannel = "latest" | "stable";

export interface Installed {
  readonly id: ProviderId;
  /** The path the tool is started at, and the file its links lead to. */
  readonly path: string;
  readonly real: string;
  readonly version: string;
  readonly platform: NodeJS.Platform;
  /** The releases this computer's Claude Code follows, or undefined when nothing tells. */
  readonly claudeChannel: () => ClaudeChannel | undefined;
}

export interface ToolSource {
  /** The public address that names the newest version. */
  readonly address: string;
  /** The version an answer names, or undefined for an answer that names none. */
  readonly read: (answer: string) => string | undefined;
  /** What brings the version `newest`, or Homebrew's newest: a program, then its arguments. */
  readonly command: (newest: string) => readonly [string, ...string[]];
}

const RELEASE = /^(\d+)\.(\d+)\.(\d+)$/;
const releaseIn = (text: string) => (RELEASE.test(text) ? text : undefined);

/** Reads JSON text of one shape, and takes the version from it. */
function reading<T>(shape: Schema.ConstraintDecoder<T>, versionOf: (answer: T) => string) {
  const decode = Schema.decodeUnknownOption(Schema.fromJsonString(shape));
  return (answer: string) => {
    const told = Option.getOrUndefined(decode(answer));
    return told === undefined ? undefined : releaseIn(versionOf(told));
  };
}

const readVersion = reading(Schema.Struct({ version: Schema.String }), ({ version }) => version);
const readChannel = reading(Schema.Struct({ tag_name: Schema.String }), ({ tag_name: tag }) =>
  tag.replace(/^rust-v/, ""),
);
const readFormula = reading(
  Schema.Struct({ versions: Schema.Struct({ stable: Schema.String }) }),
  ({ versions }) => versions.stable,
);
// A cask's version can go on with the number of its build after a comma.
const readCask = reading(
  Schema.Struct({ version: Schema.String }),
  ({ version }) => version.split(",", 1)[0] ?? "",
);

/** The npm package of a tool. OpenCode's second generation has one of its own. */
function packageOf({ id, version }: Installed): string | undefined {
  if (id === "codex") return "@openai/codex";
  if (id === "claude") return "@anthropic-ai/claude-code";
  if (id === "pi") return "@earendil-works/pi-coding-agent";
  if (id !== "opencode") return undefined;
  return version.startsWith("1.") ? "opencode-ai" : "@opencode/cli";
}

const slashed = (path: string) => path.replaceAll("\\", "/").toLowerCase();

/**
 * `path` as one word of a line, in the shell of the person's system. Undefined for one that
 * could end its line, or its quotes in PowerShell, which takes curly ones for quotes too.
 */
function word(path: string, platform: NodeJS.Platform): string | undefined {
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(path)) return undefined;
  if (platform === "win32") {
    if (/['"\u2018-\u201F]/.test(path)) return undefined;
    // PowerShell takes a word that starts with an at sign for one of its variables.
    return /^(?!@)[\w./:\\@=-]+$/.test(path) ? path : `'${path}'`;
  }
  return /^[\w./@=-]+$/.test(path) ? path : `'${path.replaceAll("'", String.raw`'\''`)}'`;
}

/** The line a person can run for `command`, or undefined where no shell could take a word of it. */
export function lineOf(command: readonly string[], platform: NodeJS.Platform): string | undefined {
  const words = command.map((part) => word(part, platform));
  if (words.includes(undefined)) return undefined;
  const line = words.join(" ");
  // PowerShell starts a program in quotes only after an ampersand.
  return line.startsWith("'") && platform === "win32" ? `& ${line}` : line;
}

const npmAddress = (name: string) =>
  `https://registry.npmjs.org/${name.replaceAll("/", "%2F")}/latest`;

/** What Homebrew calls each tool. Any other package holds something else, such as mise. */
const BREWED: Partial<Record<ProviderId, readonly string[]>> = {
  codex: ["codex"],
  claude: ["claude-code", "claude-code@latest"],
  opencode: ["opencode"],
  pi: ["pi-coding-agent"],
};

interface Keg {
  /** Its Homebrew, as a computer can have two. */
  readonly brew: string;
  readonly name: string;
  readonly cask: boolean;
}

/** The Homebrew package that holds `real`, if one does. */
function kegOf(real: string, platform: NodeJS.Platform): Keg | undefined {
  const keg = platform === "win32" ? null : /^(.*?)\/(cellar|caskroom)\/([^/]+)\//i.exec(real);
  if (keg === null) return undefined;
  const cask = keg[2]?.toLowerCase() === "caskroom";
  return { brew: `${keg[1] ?? ""}/bin/brew`, name: keg[3] ?? "", cask };
}

/** Homebrew's own version, as it can take days to follow the vendor's. */
function homebrew(id: ProviderId, { brew, name, cask }: Keg): ToolSource | undefined {
  if (BREWED[id]?.includes(name) !== true) return undefined;
  const kind = cask ? "cask" : "formula";
  return {
    address: `https://formulae.brew.sh/api/${kind}/${encodeURIComponent(name)}.json`,
    read: cask ? readCask : readFormula,
    command: () => [brew, "upgrade", ...(cask ? ["--cask"] : []), name],
  };
}

/** The global install of the package manager that owns `real`, or undefined for any other place. */
function managerOf(
  { real, platform }: Installed,
  name: string,
): readonly [string, ...string[]] | undefined {
  const path = slashed(real);
  if (/\/pnpm\/global\/|\/(?:library|\.local\/share|appdata\/local)\/pnpm\//.test(path))
    return ["pnpm", "add", "-g"];
  if (/\/\.bun\/(?:bin|install\/global)\//.test(path)) return ["bun", "add", "-g"];
  const at = path.lastIndexOf(`/node_modules/${name}/`);
  const before = at < 0 ? "" : path.slice(0, at);
  // A package inside another one or a project's is no global install, and nothing changes Nix's.
  if (before.includes("/node_modules/") || before.startsWith("/nix/store/")) return undefined;
  // mise keeps such a package in a folder of its own, unless its Node installed it.
  const mise = /\/mise\/installs\/([^/]+)\//.exec(before)?.[1];
  if (mise !== undefined && mise !== "node") return undefined;
  const windows = platform === "win32";
  if (!before.endsWith(windows ? "/npm" : "/lib")) return undefined;
  // The npm of a terminal can install into another folder. One of npm 12 asks before it runs scripts.
  const end = real.length - path.length + at;
  const folder = real.slice(0, windows ? end : end - "/lib".length) || "/";
  return ["npm", "install", "-g", "--prefix", folder, `--allow-scripts=${name}`];
}

/** The tool as its vendor's own script installed it, which updates itself. */
function vendors(tool: Installed, name: string): ToolSource | undefined {
  const { id, path, real } = tool;
  const places = [slashed(path), slashed(real)];
  if (id === "codex" && places.some((place) => place.includes("/packages/standalone/")))
    return {
      address: "https://releases.openai.com/codex/channels/latest",
      read: readChannel,
      command: () => [path, "update"],
    };
  if (id === "claude" && places.some((place) => CLAUDE_PLACE.test(place))) {
    const channel = tool.claudeChannel();
    if (channel === undefined) return undefined;
    return {
      address: `https://downloads.claude.ai/claude-code-releases/${channel}`,
      read: (answer) => releaseIn(answer.trim()),
      command: () => [path, "update"],
    };
  }
  if (id === "opencode" && places.some((place) => OPENCODE_PLACE.test(place)))
    return {
      address: npmAddress(name),
      read: readVersion,
      // An older one with no version named takes the next generation too.
      command: (newest) => [path, "upgrade", newest],
    };
  return undefined;
}

// A plain file at ~/.local/bin/claude is a wrapper of someone's own, which Claude Code can't update.
const CLAUDE_PLACE = /\/\.local\/bin\/claude\.exe$|\/\.local\/share\/claude\/|\/claude\/versions\//;
const OPENCODE_PLACE = /\/\.opencode\/bin\/opencode(?:\.exe)?$/;

/**
 * Where the newest version of `tool` is asked for, and what updates it. Undefined for a tool that
 * a desktop app brought, whose installer nothing tells, or whose vendor has no public answer.
 */
export function toolSource(tool: Installed): ToolSource | undefined {
  const name = packageOf(tool);
  if (name === undefined) return undefined;
  const real = tool.real.replaceAll("\\", "/");
  const keg = kegOf(real, tool.platform);
  // What Homebrew's Node installed belongs to npm.
  if (keg !== undefined && !/^node(?:@|$)/.test(keg.name)) return homebrew(tool.id, keg);
  const own = vendors(tool, name);
  if (own !== undefined) return own;
  const manager = managerOf(tool, name);
  if (manager === undefined) return undefined;
  return {
    address: npmAddress(name),
    read: readVersion,
    command: (newest) => [...manager, `${name}@${newest}`],
  };
}

const numbersOf = (version: string) =>
  /^(\d+)\.(\d+)\.(\d+)(?:-|$)/.exec(version)?.slice(1).map(Number);

/** Whether `version` comes before the release `newest`. One that can't be read does not. */
export function isBehind(version: string, newest: string): boolean {
  const [had, out] = [numbersOf(version), numbersOf(newest)];
  if (had === undefined || out === undefined) return false;
  const at = had.findIndex((part, place) => part !== out[place]);
  // An early version of a release comes before it.
  if (at < 0) return version.includes("-") && !newest.includes("-");
  return (had[at] ?? 0) < (out[at] ?? 0);
}

/** Whether `version` is `wanted` or a later one. One that can't be read is not. */
export const hasReached = (version: string, wanted: string): boolean =>
  numbersOf(version) !== undefined && !isBehind(version, wanted);

/** Whether both are of one generation, as 1.4.0 and 1.9.2 are. */
export const sameGeneration = (one: string, other: string): boolean =>
  numbersOf(one)?.[0] === numbersOf(other)?.[0];
