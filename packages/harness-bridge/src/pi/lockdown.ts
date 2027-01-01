import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { HarnessTurn } from "../harness.ts";
import {
  besideTyped,
  flagsOf,
  type GivesWay,
  isAnyTyped,
  names,
  NOTHING_TYPED,
  type Typed,
  withoutConnection,
  withVariables,
} from "../typed.ts";

export interface PiModel {
  readonly provider: string;
  readonly id: string;
}

export interface PiSetup {
  readonly program: string;
  readonly cli?: string;
  readonly path: string;
  /** What the person typed for Pi, which wins over the lockdown (ARCHITECTURE §3.3). */
  readonly typed?: Typed;
  /** The person's own variables, for a turn with their own setup (own-setup.ts). */
  readonly env?: Readonly<Record<string, string>>;
  /** The turn runs with the person's own tools, servers and settings, and asks them before it acts. */
  readonly ownSetup?: boolean;
}

// How ApplyCalm speaks to Pi, whatever the person typed. T3 Code keeps the same ones.
export const CONNECTION = {
  alone: ["--no-session", "--no-mcp", "--print", "-p", "--continue", "-c", "--resume", "-r", "-v"],
  withValue: ["--mode", "--session", "--session-id"],
};
// Pi gives its tools as one list, so the person's own join ApplyCalm's in it.
export const TOOLS = ["--tools", "-t"];
const OURS = "mcp__applycalm__ac_*";
const PROMPTS = ["--system-prompt", "--append-system-prompt"];

const flags: readonly GivesWay[] = [
  [["--offline"], "--offline"],
  [["--no-approve"], "--approve", "-a"],
  [["--no-extensions"], "--no-extensions", "-ne"],
  [["--no-skills"], "--no-skills", "-ns"],
  [["--no-prompt-templates"], "--no-prompt-templates", "-np"],
  [["--no-themes"], "--no-themes"],
  [["--no-context-files"], "--no-context-files", "-nc"],
];

// Pi takes `--flag value` alone and reads `--flag=value` as an extension's (T3 Code's source).
const spaced = (args: readonly string[]) => {
  const flagged = flagsOf(args).flatMap((arg) => {
    const [, flag, value] =
      /^(--(?:tools|model|provider|thinking|system-prompt|append-system-prompt|extension|skill))=(.*)$/su.exec(
        arg,
      ) ?? [];
    return flag === undefined || value === undefined ? [arg] : [flag, value];
  });
  return [...flagged, ...args.slice(flagsOf(args).length)];
};

/** The tools the person's arguments list. */
export const toolsIn = (args: readonly string[]) =>
  flagsOf(args).filter((_, index) => TOOLS.includes(args[index - 1] ?? ""));

/** What follows the last `flag`, which is the one Pi takes. */
export const valueOf = (args: readonly string[], flag: string): string | undefined =>
  flagsOf(args).findLast((_, index) => args[index - 1] === flag);

export const typedFor = ({ typed = NOTHING_TYPED }: Pick<PiSetup, "typed">): Typed => ({
  ...typed,
  args: spaced(typed.args),
});

/** Which parts of a run the person's own arguments decide. */
export const decidedBy = ({ args }: Typed) => ({
  model: names(args, "--model", "--provider"),
  effort: names(args, "--thinking"),
});

async function configure(dir: string, turn: HarnessTurn) {
  const file = join(dir, "prompt.ts");
  const source = new URL(
    import.meta.url.endsWith(".ts") ? "./prompt.ts" : "./prompt.js",
    import.meta.url,
  );
  await copyFile(source, file);
  const applycalm = {
    url: turn.server.url,
    headers: { Authorization: "${APPLYCALM_MCP_AUTH}" },
    timeout: turn.server.toolTimeoutSec,
    exposure: "direct",
  };
  await writeFile(join(dir, "mcp.json"), JSON.stringify({ mcpServers: { applycalm } }), {
    flag: "wx",
    mode: 0o600,
  });
  return file;
}

interface PiRun {
  readonly turn: HarnessTurn;
  readonly selected: PiModel;
}

/** What only a run adds, beside the person's own variables. */
function runEnv(typed: Typed, theirs: readonly string[], run?: PiRun) {
  if (!run) return {};
  return {
    APPLYCALM_MCP_AUTH: run.turn.server.authorization,
    APPLYCALM_INSTRUCTIONS: run.turn.prompt,
    ...(isAnyTyped(typed) ? { APPLYCALM_MORE_TOOLS: "1" } : {}),
    ...(names(theirs, ...PROMPTS) ? { APPLYCALM_OWN_PROMPT: "1" } : {}),
  };
}

export async function piCommand(setup: PiSetup, cwd: string, run?: PiRun) {
  const home = join(cwd, "home");
  const dir = join(home, "agent");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const base = {
    PATH: setup.path,
    HOME: home,
    USERPROFILE: home,
    PI_CODING_AGENT_DIR: dir,
    TMPDIR: home,
    TEMP: home,
    TMP: home,
    PI_OFFLINE: "1",
    LANG: "en_US.UTF-8",
  };
  const settings = { retry: { enabled: false }, compaction: { enabled: false } };
  await writeFile(join(dir, "settings.json"), JSON.stringify(settings), {
    flag: "wx",
    mode: 0o600,
  });
  const typed = typedFor(setup);
  const theirs = withoutConnection(typed.args, {
    alone: CONNECTION.alone,
    withValue: [...CONNECTION.withValue, ...(run ? TOOLS : [])],
  });
  const args = [
    ...(setup.cli ? [setup.cli] : []),
    "--mode",
    "rpc",
    "--no-session",
    ...besideTyped(theirs, flags),
  ];
  if (run) {
    const extension = await configure(dir, run.turn);
    args.push(
      "-e",
      "builtin:mcp",
      "-e",
      extension,
      "--tools",
      [OURS, ...toolsIn(typed.args)].join(","),
      ...(decidedBy(typed).model
        ? []
        : ["--provider", run.selected.provider, "--model", run.selected.id]),
    );
  } else args.push("--no-tools", "--no-mcp");
  args.push(...theirs);
  const env = {
    ...withVariables(base, typed.variables),
    // Pi reads ApplyCalm's tool server and prompt from here.
    PI_CODING_AGENT_DIR: dir,
    ...runEnv(typed, theirs, run),
  };
  return { program: setup.program, args, cwd, env, ready: join(dir, "ready") };
}
