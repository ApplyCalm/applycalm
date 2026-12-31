// How Antigravity and Kiro start in a turn with the person's own setup (ARCHITECTURE §3.3, "User
// override"): with their settings, and ApplyCalm's tool server beside those. The owner reads every
// change to this file line by line (rule 28).
import { randomBytes } from "node:crypto";
import { copyFile, mkdir, stat, symlink, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import type { AcpCommand, Selection } from "../acp/client.ts";
import type { HarnessTurn } from "../harness.ts";
import { besideTyped } from "../typed.ts";
import { AGENT, sessionOf } from "./acp-session.ts";
import { antigravityAsks } from "./antigravity-asks.ts";
import { kiroAsks } from "./kiro-asks.ts";

/** What a start has whatever the setup: the person's own arguments and variables among it. */
interface Start {
  readonly program: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly turn: HarnessTurn;
}

type OwnSetup = Pick<AcpCommand, "program" | "args" | "cwd" | "env" | "session" | "permits"> &
  Pick<AcpCommand, "clientMeta" | "ifOffered" | "mode">;

// A name for this run alone, so no server of the person's, whatever they call it, passes for this one.
export const serverName = () => `${AGENT}-${randomBytes(4).toString("hex")}`;

const isMissing = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/** Whether a folder or a file is at `path`, or nothing. */
export async function kindAt(path: string): Promise<"folder" | "file" | undefined> {
  try {
    const seen = await stat(path);
    return seen.isDirectory() ? "folder" : seen.isFile() ? "file" : undefined;
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

/** Puts what the person has at `from` at `to`. Windows lets only an administrator link a file. */
export async function lend(from: string, to: string, platform = process.platform) {
  const kind = await kindAt(from);
  if (kind === undefined) return;
  await mkdir(dirname(to), { recursive: true, mode: 0o700 });
  if (kind === "folder") await symlink(from, to, platform === "win32" ? "junction" : "dir");
  else if (platform === "win32") await copyFile(from, to);
  else await symlink(from, to, "file");
}

/**
 * Puts the person's instructions, rules, servers and skills in the settings folder `own`, as T3 Code
 * does. Antigravity reads no file behind a link that leaves its folder, so its skills go by path.
 */
async function lendSettings(theirs: string, own: string) {
  for (const part of [
    ["AGENTS.md"],
    ["GEMINI.md"],
    ["config", "rules"],
    ["config", "mcp_config.json"],
  ])
    await lend(join(theirs, ...part), join(own, ...part));
  const list = join(theirs, "config", "skills.json");
  const folders = [join(theirs, "config", "skills"), join(theirs, "antigravity-cli", "skills")];
  const kinds = await Promise.all(folders.map(kindAt));
  const entries = folders.filter((_, index) => kinds[index] === "folder").map((path) => ({ path }));
  const inherits = (await kindAt(list)) === "file" ? [{ path: list }] : [];
  await writeFile(join(own, "config", "skills.json"), JSON.stringify({ inherits, entries }), {
    flag: "wx",
    mode: 0o600,
  });
}

/**
 * Antigravity in a settings folder of the run's own, so the conversation goes with the run and none
 * of the person's rules lets a command or a file through without asking. Hooks and plugins stay out.
 */
export async function antigravityOwnSetup({ program, args, env, turn }: Start): Promise<OwnSetup> {
  const own = join(turn.cwd, "gemini");
  const dir = join(own, "antigravity-cli");
  const work = join(turn.cwd, "work");
  const ours = serverName();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await mkdir(join(own, "config"), { mode: 0o700 });
  await mkdir(work, { mode: 0o700 });
  const home = env[process.platform === "win32" ? "USERPROFILE" : "HOME"] ?? "";
  if (isAbsolute(home)) await lendSettings(join(home, ".gemini"), own);
  const settings = {
    agentMode: "default",
    toolPermission: "request-review",
    allowNonWorkspaceAccess: "off",
    // Antigravity saves a long result of a tool in a file there and shows the agent only its path.
    permissions: { allow: [`mcp(${ours}/*)`, `read_file(${join(dir, "brain")})`] },
  };
  await writeFile(join(dir, "settings.json"), JSON.stringify(settings), {
    flag: "wx",
    mode: 0o600,
  });
  return {
    program,
    args: [
      "acp",
      ...besideTyped(args, [
        [["--gemini-dir", own], "--gemini-dir"],
        [["--disable-telemetry"], "--disable-telemetry"],
      ]),
      ...args,
    ],
    cwd: work,
    env,
    // Beside many tools of the person's, Antigravity would leave these for a search to find.
    session: sessionOf(turn, { antigravity: { eagerMcpServers: [ours] } }, ours),
    // Newer versions start in a mode that lets edits and commands through by itself.
    mode: "default",
    permits: antigravityAsks(turn.asks),
  };
}

// Kiro would keep what is in the CV for the person's other work. Its `memory` tool goes with the
// mode, and what it keeps by itself with either.
const MEMORY = { mode: "disabled", reflection: false };
const NO_MEMORY: Selection = ["memoryReflection", "off"];

/** Kiro with the person's own settings, whose permission rules say what it asks about. */
export function kiroOwnSetup({ program, args, env, turn }: Start): OwnSetup {
  const { cwd, asks } = turn;
  const ours = serverName();
  return {
    program,
    args: [
      "acp",
      ...besideTyped(args, [[["--agent-engine=v3"], "--agent-engine"], [["--auth-method=cli"]]]),
      ...args,
    ],
    cwd,
    env,
    session: sessionOf(turn, { kiro: { settings: { memory: MEMORY } } }, ours),
    // Kiro runs the person's hooks itself, but only for a client that says so (T3 Code's source). Its
    // own questions reach only one that says it takes them, and else count as answered with a yes.
    clientMeta: { kiro: { hooks: { enabled: true, v2: true }, userInput: true } },
    ifOffered: [NO_MEMORY],
    permits: kiroAsks(asks, { ours, cwd }),
  };
}
