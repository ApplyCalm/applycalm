// How Grok Build starts in a turn with the person's own setup (ARCHITECTURE §3.3, "User override"):
// with their settings, and ApplyCalm's tool server beside those. The owner reads every change to this
// file line by line (rule 28).
import { constants } from "node:fs";
import { copyFile, mkdir, readdir, readFile, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AcpCommand } from "../acp/client.ts";
import type { HarnessTurn } from "../harness.ts";
import { besideTyped, type Flags, names, partedBy, type Typed, withVariables } from "../typed.ts";
import { kindAt, lend, serverName } from "./acp-own-setup.ts";
import { sessionOf } from "./acp-session.ts";
import { grokAsks } from "./grok-asks.ts";
import type { CliPick } from "./provider.ts";
import { grokAnswered } from "./usage.ts";

// What a run gets of the person's Grok folder. What Grok keeps there of its own work stays out: the
// sessions, which hold what the person allowed for good, the memory, the logs and trusted folders.
const LENT = [
  "AGENTS.md",
  "agents",
  "commands",
  "config.toml",
  "disabled-hooks",
  "installed-plugins",
  "lsp.json",
  "managed_config.sig.json",
  "managed_config.toml",
  "managed_identity.sig.json",
  "marketplace-cache",
  "personas",
  "plugin-data",
  "plugins",
  "requirements.toml",
  "roles",
  "rules",
  "sandbox.toml",
  "settings.json",
  "skills",
  "workflows",
];

const keep = (file: string, content: string | Uint8Array) =>
  writeFile(file, content, { flag: "wx", mode: 0o600 });

/** Copies a folder, also one behind a link, to one that the app can remove again. */
async function copyFolder(from: string, to: string) {
  if ((await kindAt(from)) !== "folder") return;
  await mkdir(to, { mode: 0o700 });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    const [theirs, own] = [join(from, entry.name), join(to, entry.name)];
    if (entry.isDirectory()) await copyFolder(theirs, own);
    else if ((await kindAt(theirs)) === "file")
      await copyFile(theirs, own, constants.COPYFILE_FICLONE);
    // A link inside can lead back to where it is, so a folder behind one stays a link.
    else await lend(theirs, own);
  }
}

/**
 * Names the person's folder of hooks as one more that Grok looks in, so a hook still finds its script
 * by a path from there. The run's own folder leads to the scripts alone, which the settings can name.
 */
async function lendHooks(theirs: string, own: string) {
  const [hooks, list] = [join(theirs, "hooks"), join(theirs, "hooks-paths")];
  const listed = (await kindAt(list)) === "file" ? await readFile(list, "utf8") : "";
  const isThere = (await kindAt(hooks)) === "folder";
  const place = isThere ? `${await realpath(hooks)}\n` : "";
  await keep(join(own, "hooks-paths"), `${place}${listed}`);
  for (const name of isThere ? await readdir(hooks) : [])
    if (!name.endsWith(".json")) await lend(join(hooks, name), join(own, "hooks", name));
}

/**
 * Puts the person's settings in the run's own Grok folder. Grok writes to some files as it starts,
 * and with a sandbox it starts only where its settings, hooks and own skills are no links.
 */
async function lendSettings(theirs: string, own: string) {
  for (const part of LENT) {
    const [from, to] = [join(theirs, part), join(own, part)];
    if ((await kindAt(from)) === "file") await keep(to, await readFile(from));
    else await lend(from, to);
  }
  // Grok renews the skills it comes with, which through a link would be the person's.
  await copyFolder(join(theirs, "bundled"), join(own, "bundled"));
  await lendHooks(theirs, own);
  // Grok renews a server's sign-in in this file, after which an older copy signs in no more.
  const signIns = "mcp_credentials.json";
  if (process.platform !== "win32") await lend(join(theirs, signIns), join(own, signIns));
}

// `grok agent` reads these after its name. In front of it Grok passes over most of them in silence.
const OF_AGENT: Flags = {
  alone: ["--always-approve", "--yolo", "--debug", "--reauth"],
  withValue: [
    "--model",
    "-m",
    "--reasoning-effort",
    "--effort",
    "--agent-profile",
    "--plugin-dir",
    "--debug-file",
    "--cli-chat-proxy-base-url",
    "--xai-api-base-url",
  ],
};
// With one of these the person says how often Grok asks.
const MODES = ["--permission-mode", "--always-approve", "--yolo"];
// These rules win over each of the person's that lets a call through without asking.
const ASKS = '[permission]\nask = ["Bash", "Edit", "MCPTool", "WebFetch"]\n';

interface Start {
  readonly program: string;
  /** What a run has whatever the setup, and what the person typed for the tool. */
  readonly env: Readonly<Record<string, string>>;
  readonly typed: Typed;
  /** The person's own Grok folder. */
  readonly theirs: string;
  readonly turn: HarnessTurn;
  readonly pick: CliPick;
}

/** The options of a session that no typed argument decides. */
const picked = ({ typed: { args }, pick }: Start): Pick<AcpCommand, "select" | "effort"> => ({
  select: names(args, "--model", "-m") ? [] : [["model", pick.model]],
  effort: names(args, "--reasoning-effort", "--effort") ? undefined : pick.effort,
});

/**
 * Grok in a folder of the run's own, so what it keeps goes with the run, in the person's home, where
 * their other tools' settings are. Its ask rules reach it as those of a project the start trusts.
 */
export async function grokOwnSetup(start: Start): Promise<AcpCommand> {
  const { program, typed, theirs, turn } = start;
  const own = join(turn.cwd, "grok");
  const work = join(turn.cwd, "work");
  await mkdir(own, { recursive: true, mode: 0o700 });
  await mkdir(join(work, ".grok"), { recursive: true, mode: 0o700 });
  await lendSettings(theirs, own);
  if (!names(typed.args, ...MODES)) await keep(join(work, ".grok", "config.toml"), ASKS);
  const [ofAgent, before] = partedBy(typed.args, OF_AGENT);
  const ours = {
    ...start.env,
    GROK_HOME: own,
    // Grok would keep what is in the CV for the person's other work.
    GROK_MEMORY: "0",
    // A question waits for the person as long as they need.
    GROK_ASK_USER_QUESTION_TIMEOUT_ENABLED: "false",
  };
  const env = withVariables(ours, typed.variables);
  const name = serverName();
  return {
    program,
    args: [
      ...besideTyped(typed.args, [[["--permission-mode", "default"], ...MODES]]),
      "--trust",
      ...before,
      "agent",
      "--no-leader",
      ...ofAgent,
      "stdio",
    ],
    cwd: work,
    env,
    session: sessionOf(turn, undefined, name),
    ...picked(start),
    levels: "reasoning_effort",
    counts: { byModel: grokAnswered },
    // On Windows nobody here knows which home Grok's `~` stands for.
    permits: grokAsks(turn.asks, {
      ours: name,
      cwd: work,
      home: process.platform === "win32" ? "" : (env["HOME"] ?? ""),
    }),
  };
}
