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
  /** What the person can run to update the tool. */
  readonly command: string;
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

/** `path` as one word of a command, in the shell of the person's system. */
function word(path: string, platform: NodeJS.Platform): string {
  if (platform === "win32")
    return /^[\w./:\\-]+$/.test(path) ? path : `& '${path.replaceAll("'", "''")}'`;
  return /^[\w./-]+$/.test(path) ? path : `'${path.replaceAll("'", String.raw`'\''`)}'`;
}

const npmAddress = (name: string) =>
  `https://registry.npmjs.org/${name.replace("/", "%2F")}/latest`;

/** Homebrew's own version, as it can take days to follow the vendor's. */
function homebrew(real: string): ToolSource | undefined {
  const keg = /\/(cellar|caskroom)\/([^/]+)\//i.exec(real);
  const name = keg?.[2] ?? "";
  // What Homebrew's Node installed belongs to npm. An odd name goes into no command.
  if (!/^[\w.@+-]+$/.test(name) || /^node(?:@|$)/.test(name)) return undefined;
  const cask = keg?.[1]?.toLowerCase() === "caskroom";
  const kind = cask ? "cask" : "formula";
  return {
    address: `https://formulae.brew.sh/api/${kind}/${encodeURIComponent(name)}.json`,
    read: cask ? readCask : readFormula,
    command: `brew upgrade ${cask ? "--cask " : ""}${name}`,
  };
}

/** The global install of the package manager that owns `real`, or undefined for any other place. */
function managerOf(real: string, name: string): string | undefined {
  const path = slashed(real);
  if (/\/pnpm\/global\/|\/(?:library|\.local\/share|appdata\/local)\/pnpm\//.test(path))
    return "pnpm add -g";
  if (/\/\.bun\/(?:bin|install\/global)\//.test(path)) return "bun add -g";
  const at = path.lastIndexOf(`/node_modules/${name}/`);
  const before = at < 0 ? "" : path.slice(0, at);
  // A package inside another one or a project's is no global install, and nothing changes Nix's.
  if (before.includes("/node_modules/") || before.startsWith("/nix/store/")) return undefined;
  // mise keeps such a package in a folder of its own, unless its Node installed it.
  const mise = /\/mise\/installs\/([^/]+)\//.exec(before)?.[1];
  if (mise !== undefined && mise !== "node") return undefined;
  return /\/(?:lib|npm)$/.test(before) ? "npm install -g" : undefined;
}

/** The tool as its vendor's own script installed it, which updates itself. */
function vendors(tool: Installed, name: string): ToolSource | undefined {
  const { id, path, real, platform } = tool;
  const places = [slashed(path), slashed(real)];
  const own = word(path, platform);
  if (id === "codex" && places.some((place) => place.includes("/packages/standalone/")))
    return {
      address: "https://releases.openai.com/codex/channels/latest",
      read: readChannel,
      command: `${own} update`,
    };
  if (id === "claude" && places.some((place) => CLAUDE_PLACE.test(place))) {
    const channel = tool.claudeChannel();
    if (channel === undefined) return undefined;
    return {
      address: `https://downloads.claude.ai/claude-code-releases/${channel}`,
      read: (answer) => releaseIn(answer.trim()),
      command: `${own} update`,
    };
  }
  if (id === "opencode" && places.some((place) => OPENCODE_PLACE.test(place)))
    return { address: npmAddress(name), read: readVersion, command: `${own} upgrade` };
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
  const brewed = homebrew(real);
  if (brewed !== undefined) return brewed;
  const own = vendors(tool, name);
  if (own !== undefined) return own;
  const manager = managerOf(real, name);
  if (manager === undefined) return undefined;
  return {
    address: npmAddress(name),
    read: readVersion,
    command: `${manager} ${name}@latest`,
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

/** Whether both are of one generation, as 1.4.0 and 1.9.2 are. */
export const sameGeneration = (one: string, other: string): boolean =>
  numbersOf(one)?.[0] === numbersOf(other)?.[0];
