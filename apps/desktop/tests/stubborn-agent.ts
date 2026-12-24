// A made-up agent that takes no stop, with the programs it started, for the tests of a force stop.
// Each program writes its pid to a file named for it in the folder it is given, and ends once the
// folder is gone, so a test that fails leaves none behind.
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const LOOK_MS = 50;

/**
 * What the agent runs: a program beside it, one in a session of its own, and one whose parent ended.
 */
const PROGRAMS = ["agent", "beside", "apart", "orphan"] as const;

/** The pid of each program that runs in `folder`, once all of them do. */
export async function pidsOnce(folder: string): Promise<readonly number[]> {
  const running = () => {
    const there = new Set(readdirSync(folder));
    return PROGRAMS.every((name) => there.has(name));
  };
  while (!running()) await setImmediate();
  return PROGRAMS.map((name) => Number(readFileSync(join(folder, name), "utf8")));
}

/** Writes a program to `folder` that starts the made-up agent with `runtime`, and gives its path. */
export function plantAgent(folder: string, runtime: string): string {
  const program = join(dirname(folder), "stubborn-agent");
  const words = [runtime, SELF, folder, "agent"].map((word) => JSON.stringify(word)).join(" ");
  writeFileSync(program, `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec ${words}\n`, { mode: 0o755 });
  return program;
}

function run(folder: string, name: string): void {
  const start = (other: string, detached = false) =>
    spawn(process.execPath, [SELF, folder, other], { detached, stdio: "ignore" });
  if (name === "between") {
    start("orphan");
    return;
  }
  process.on("SIGTERM", () => undefined);
  if (name === "agent") {
    start("beside");
    start("apart", true);
    start("between");
  }
  writeFileSync(join(folder, `${name}.part`), String(process.pid));
  renameSync(join(folder, `${name}.part`), join(folder, name));
  setInterval(() => {
    if (!existsSync(folder)) process.exit();
  }, LOOK_MS);
}

const [, script, folder, name] = process.argv;
if (script === SELF && folder !== undefined && name !== undefined) run(folder, name);
