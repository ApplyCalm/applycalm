import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { HarnessTurn } from "../harness.ts";

export interface PiModel {
  readonly provider: string;
  readonly id: string;
}

export interface PiSetup {
  readonly program: string;
  readonly cli?: string;
  readonly path: string;
}

const flags = [
  "--mode",
  "rpc",
  "--offline",
  "--no-session",
  "--no-approve",
  "--no-extensions",
  "--no-skills",
  "--no-prompt-templates",
  "--no-themes",
  "--no-context-files",
];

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

export async function piCommand(
  setup: PiSetup,
  cwd: string,
  run?: { turn: HarnessTurn; selected: PiModel },
) {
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
  const args = setup.cli ? [setup.cli, ...flags] : [...flags];
  if (run) {
    const extension = await configure(dir, run.turn);
    args.push(
      "-e",
      "builtin:mcp",
      "-e",
      extension,
      "--tools",
      "mcp__applycalm__ac_*",
      "--provider",
      run.selected.provider,
      "--model",
      run.selected.id,
    );
  } else args.push("--no-tools", "--no-mcp");
  const env = run
    ? {
        ...base,
        APPLYCALM_MCP_AUTH: run.turn.server.authorization,
        APPLYCALM_INSTRUCTIONS: run.turn.prompt,
      }
    : base;
  return { program: setup.program, args, cwd, env, ready: join(dir, "ready") };
}
