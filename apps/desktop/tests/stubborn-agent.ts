// A made-up agent that takes no stop, with the programs it started, for the tests of a force stop.
// Each program writes its pid to a file named for it in the folder it is given, and ends once the
// folder is gone, so a test that fails leaves none behind.
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getTestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const LOOK_MS = 50;
const MOST = 150;
// Under the 5 s Bun gives a test, so its `finally` still runs and ends the made-up programs.
const PATIENCE_MS = process.versions["bun"] === undefined ? 20_000 : 4_000;

/**
 * What the agent runs: a program beside it, one in a session of its own, and one whose parent ended.
 */
const PROGRAMS = ["agent", "beside", "apart", "orphan"] as const;

export const runs = (pid: number): boolean => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

/**
 * Waits until `met` holds, or fails with `late` once it waited too long, or as the test at work
 * ends. Bun gives a test past its time no signal, and a wait that goes on keeps the test's folder,
 * and so the made-up programs in it.
 */
export async function until(met: () => boolean, late: string): Promise<void> {
  const end = performance.now() + PATIENCE_MS;
  const signal = getTestContext()?.signal;
  while (!met()) {
    signal?.throwIfAborted();
    if (performance.now() > end) throw new Error(late);
    await setImmediate();
  }
}

/** The pid the program `name` wrote to `folder`, once it did. */
export async function pidOnce(folder: string, name: string): Promise<number> {
  const file = join(folder, name);
  await until(() => existsSync(file), `The program ${name} wrote no pid`);
  return Number(readFileSync(file, "utf8"));
}

/** The pid of each program that runs in `folder`, once all of them do and the orphan's parent ended. */
export async function pidsOnce(folder: string): Promise<readonly number[]> {
  const pidOf = (name: string) => Number(readFileSync(join(folder, name), "utf8"));
  const running = () => {
    const there = new Set(readdirSync(folder));
    return [...PROGRAMS, "between"].every((name) => there.has(name)) && !runs(pidOf("between"));
  };
  await until(running, "The made-up agent did not start all its programs");
  return PROGRAMS.map(pidOf);
}

/** Writes a program to `folder` that starts the made-up agent with `runtime`, and gives its path. */
export function plantAgent(folder: string, runtime: string): string {
  const program = join(dirname(folder), "stubborn-agent");
  const words = [runtime, SELF, folder, "agent"].map((word) => JSON.stringify(word)).join(" ");
  writeFileSync(program, `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec ${words}\n`, { mode: 0o755 });
  return program;
}

/**
 * Starts an agent with a program in a session of its own that keeps starting others, which writes
 * its pid to `folder` once it does.
 */
export const startBreeding = (folder: string) =>
  spawn(process.execPath, [SELF, folder, "keeper"], { detached: true, stdio: "ignore" });

/**
 * Starts an agent with two programs in a session of their own, `leader` and `hander`. Both end as
 * soon as `folder` has a file `go`, and `hander` starts another, `heir`, as its last act.
 */
export const startHanding = (folder: string) =>
  spawn(process.execPath, [SELF, folder, "holder"], { detached: true, stdio: "ignore" });

/** Starts a program each moment, and its parent ends at once. It stops at `MOST` if none stops it. */
function breed(folder: string): void {
  const young = `while [ -d "$0" ]; do sleep 1; done &`;
  let started = 0;
  const breeding = setInterval(() => {
    if (++started === MOST) clearInterval(breeding);
    spawn("/bin/sh", ["-c", young, folder], { stdio: "ignore" });
  }, 5);
}

function run(folder: string, name: string): void {
  const start = (other: string, detached = false) =>
    spawn(process.execPath, [SELF, folder, other], { detached, stdio: "ignore" });
  const told = () => {
    writeFileSync(join(folder, `${name}.part`), String(process.pid));
    renameSync(join(folder, `${name}.part`), join(folder, name));
  };
  if (name === "between") {
    start("orphan").unref();
    told();
    return;
  }
  process.on("SIGTERM", () => undefined);
  if (name === "agent") {
    start("beside");
    start("apart", true);
    start("between");
  }
  if (name === "keeper") start("breeder", true);
  if (name === "breeder") breed(folder);
  if (name === "holder") start("leader", true);
  if (name === "leader") start("hander");
  told();
  setInterval(() => {
    if (!existsSync(folder)) process.exit();
    if (!["leader", "hander"].includes(name) || !existsSync(join(folder, "go"))) return;
    if (name === "hander") start("heir").unref();
    process.exit();
  }, LOOK_MS);
}

const [, script, folder, name] = process.argv;
if (script === SELF && folder !== undefined && name !== undefined) run(folder, name);
