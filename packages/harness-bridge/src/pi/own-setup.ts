// How Pi starts in a turn with the person's own setup (ARCHITECTURE §3.3, "User override"): with
// their settings, extensions and sign-ins, and ApplyCalm's extension before those. The owner reads
// every change to this file line by line (rule 28).
import { randomBytes } from "node:crypto";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { serverName } from "../cli/acp-own-setup.ts";
import { cliEnv } from "../cli/provider.ts";
import type { HarnessTurn } from "../harness.ts";
import { besideTyped, names, withoutConnection, withVariables } from "../typed.ts";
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

/** The person's arguments, where a list of the tools that Pi has also holds ApplyCalm's. */
function withOurs(args: readonly string[], ours: string) {
  const list =
    toolsIn(args)
      .at(-1)
      ?.split(",")
      .map((name) => name.trim()) ?? [];
  const isNone = names(args, "--no-tools", "-nt");
  // A list that only adds and takes away leaves every other tool, unless there is none.
  if (!isNone && (list.length === 0 || list.some((name) => /^[+-]/u.test(name)))) return args;
  const tools = list
    .filter((name) => !/^(?:-.*)?$/u.test(name))
    .map((name) => name.replace("+", ""));
  // Pi keeps the tools of every server until a list is empty or names a tool of one.
  const isOnlyThose = tools.length === 0 || tools.some((name) => name.startsWith("mcp__"));
  const rest = withoutConnection(args, { alone: [], withValue: TOOLS });
  return ["--tools", [...tools, isOnlyThose ? ours : "mcp__*"].join(","), ...rest];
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
  const [ready, file] = [join(own, "ready"), join(own, "start.json")];
  const given = {
    name,
    url: turn.server.url,
    authorization: turn.server.authorization,
    timeout: String(turn.server.toolTimeoutSec),
    mark,
    instructions: turn.prompt,
    ready,
  };
  await writeFile(file, JSON.stringify(given), { flag: "wx", mode: 0o600 });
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
      // ApplyCalm's tools need Pi's own extension for servers, which a person can have turned off.
      "-e",
      "builtin:mcp",
      ...picked(decidedBy(typed), start),
      ...theirs,
    ],
    cwd: work,
    env: { ...withVariables(ours, typed.variables), APPLYCALM_START: file },
    ready,
    answers: piAsks(turn.asks, mark),
  };
}
