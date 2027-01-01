// How Pi starts in a turn with the person's own setup (ARCHITECTURE §3.3, "User override"): with
// their settings, extensions and sign-ins, and ApplyCalm's extension before those. The owner reads
// every change to this file line by line (rule 28).
import { randomBytes } from "node:crypto";
import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { serverName } from "../cli/acp-own-setup.ts";
import { cliEnv } from "../cli/provider.ts";
import type { HarnessTurn } from "../harness.ts";
import { besideTyped, withoutConnection, withVariables } from "../typed.ts";
import { piAsks } from "./asks.ts";
import type { PiCommand } from "./client.ts";
import {
  CONNECTION,
  decidedBy,
  type PiModel,
  type PiSetup,
  TOOLS,
  toolsIn,
  typedFor,
} from "./lockdown.ts";

interface Start {
  readonly setup: PiSetup;
  readonly turn: HarnessTurn;
  readonly selected: PiModel;
  readonly effort: string | undefined;
}

const EXTENSION = new URL(
  import.meta.url.endsWith(".ts") ? "./own-extension.ts" : "./own-extension.js",
  import.meta.url,
);

/** The person's list of tools with ApplyCalm's in it. One that only adds and removes keeps all. */
function withOurs(args: readonly string[], ours: string) {
  const lists = toolsIn(args);
  const isWhole = lists.some((list) => list.split(",").some((name) => !/^\s*[+-]/u.test(name)));
  if (!isWhole) return args;
  const rest = withoutConnection(args, { alone: [], withValue: TOOLS });
  return ["--tools", [...lists, ours].join(","), ...rest];
}

/** What a turn starts with that its picker decides, unless the person's arguments name it. */
function picked(decided: ReturnType<typeof decidedBy>, { selected, effort }: Start) {
  return [
    ...(decided.model ? [] : ["--provider", selected.provider, "--model", selected.id]),
    ...(decided.effort || effort === undefined ? [] : ["--thinking", effort]),
  ];
}

/**
 * Pi with the person's own folder, where ApplyCalm writes nothing. The turn leaves no session, and
 * the long results that Pi keeps in temporary files go with the run's folder.
 */
export async function piOwnSetup(start: Start): Promise<PiCommand> {
  const { setup, turn } = start;
  const [own, work, temp] = [join(turn.cwd, "pi"), join(turn.cwd, "work"), join(turn.cwd, "temp")];
  for (const folder of [own, work, temp]) await mkdir(folder, { recursive: true, mode: 0o700 });
  const extension = join(own, "applycalm.ts");
  await copyFile(EXTENSION, extension);
  const typed = typedFor(setup);
  const [name, mark] = [serverName(), randomBytes(16).toString("hex")];
  const ready = join(own, "ready");
  const theirs = withOurs(
    withoutConnection(typed.args, CONNECTION),
    `mcp__${name.replaceAll("-", "_")}__ac_*`,
  );
  const ours = {
    ...cliEnv(setup.env ?? {}, ["PI_CODING_AGENT_DIR"]),
    PATH: setup.path,
    TMPDIR: temp,
    TEMP: temp,
    TMP: temp,
    LANG: "en_US.UTF-8",
    // Pi would look for a newer version of itself and of its lists of models.
    PI_OFFLINE: "1",
  };
  return {
    program: setup.program,
    args: [
      ...(setup.cli ? [setup.cli] : []),
      "--mode",
      "rpc",
      "--no-session",
      ...besideTyped(theirs, [[["--offline"], "--offline"]]),
      // Pi asks the extensions in this order, so this one is asked first.
      "-e",
      extension,
      ...picked(decidedBy(typed), start),
      ...theirs,
    ],
    cwd: work,
    env: {
      ...withVariables(ours, typed.variables),
      APPLYCALM_MCP_NAME: name,
      APPLYCALM_MCP_URL: turn.server.url,
      APPLYCALM_MCP_AUTH: turn.server.authorization,
      APPLYCALM_MCP_TIMEOUT: String(turn.server.toolTimeoutSec),
      APPLYCALM_ASK_MARK: mark,
      APPLYCALM_INSTRUCTIONS: turn.prompt,
      APPLYCALM_READY: ready,
    },
    ready,
    answers: piAsks(turn.asks, mark),
  };
}
