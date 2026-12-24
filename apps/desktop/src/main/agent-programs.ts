// The programs of one turn's agent, for a force stop to end when they don't answer a stop: those
// its harness started, and every program those started. Each is known by the process that started
// it, never by its name (T3_FEATURES §3).
import { type ChildProcess, execFile } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import type { ToldPrograms } from "@applycalm/harness-bridge/turn-programs";
import { endGroup } from "./program-group.ts";
import { endTree } from "./windows-tools.ts";

/** One running program. The system gives a pid out again, so `began` tells two apart. */
interface Program {
  readonly parent: number;
  readonly group: number;
  readonly began: number;
  /** Whether it stands still, and so starts no other. */
  readonly still: boolean;
}

type Programs = ReadonlyMap<number, Program>;

export interface AgentPrograms extends ToldPrograms {
  /** Notes what the agent runs now, so a program whose parent ends as the turn stops is known. */
  readonly look: () => Promise<void>;
  /** Ends what an agent left running that its harness had to kill, as it had no way to do so. */
  readonly endLeft: () => Promise<void>;
  /** Ends all of them at once, and fails when one still runs after that. */
  readonly kill: () => Promise<void>;
}

// How long the programs have to stand still, how long each has to go once it is killed, and how
// often the app looks.
const STILL_WITHIN_MS = 500;
const GONE_WITHIN_MS = 2000;
const LOOK_MS = 20;
// Linux works out when a program began anew each time, and can be a second off.
const SAME_WITHIN_MS = 1000;

const LINE = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.+?)\s*$/u;
const COLUMNS = ["pid=", "ppid=", "pgid=", "state=", "lstart="].flatMap((name) => ["-o", name]);

/** The programs `ps` lists. One that has ended and waits for its parent runs no more. */
export function programsIn(listed: string): Programs {
  const table = new Map<number, Program>();
  for (const line of listed.split("\n")) {
    const [, pid, parent, group, state, began] = LINE.exec(line) ?? [];
    if (began === undefined || state?.startsWith("Z")) continue;
    table.set(Number(pid), {
      parent: Number(parent),
      group: Number(group),
      began: Date.parse(began),
      still: state?.startsWith("T") === true,
    });
  }
  return table;
}

const run = promisify(execFile);

async function programsNow(): Promise<Programs> {
  const { stdout } = await run("ps", ["-A", ...COLUMNS], {
    env: { PATH: "/bin:/usr/bin", LC_ALL: "C" },
    maxBuffer: 16 * 1024 * 1024,
    timeout: GONE_WITHIN_MS,
  });
  return programsIn(stdout);
}

/**
 * The programs in `table` that are the agent's: those of `known` that still run, every program one
 * of these started, and every program in a group with one of these. The agent leads a session of its
 * own, so no other's program is in such a group, and no other's gets its number while one of it
 * runs. The group of a program in `ended` counts too, which is only sure just after that ended.
 */
export function familyOf(
  table: Programs,
  known: ReadonlyMap<number, Pick<Program, "began">>,
  ended: ReadonlySet<number> = new Set(),
): Programs {
  const family = new Map<number, Program>();
  const groups = new Set([...ended].filter((pid) => !table.has(pid)));
  const add = (pid: number, program: Program) => {
    family.set(pid, program);
    groups.add(program.group);
  };
  for (const [pid, { began }] of known) {
    const program = table.get(pid);
    if (program && Math.abs(program.began - began) <= SAME_WITHIN_MS) add(pid, program);
  }
  let before = -1;
  while (family.size > before) {
    before = family.size;
    for (const [pid, program] of table)
      if (family.has(program.parent) || groups.has(program.group)) add(pid, program);
  }
  return family;
}

const isOver = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null;

const running = (children: ReadonlyMap<number, ChildProcess>) =>
  [...children].filter(([, child]) => !isOver(child));

const inTime = (ms: number) => {
  const late = performance.now() + ms;
  return () => performance.now() < late;
};

const stillRuns = () => new Error("A program of the agent did not end");

function signal(pids: Iterable<number>, name: "SIGSTOP" | "SIGKILL"): void {
  for (const pid of pids) {
    try {
      process.kill(pid, name);
    } catch (error) {
      // It ended meanwhile, or is one the app may not end, which the next look still finds.
      const code = error instanceof Error && "code" in error ? error.code : undefined;
      if (code !== "ESRCH" && code !== "EPERM") throw error;
    }
  }
}

/** Finds the programs of `children`, one look after the other, so none undoes a newer one. */
function finder(children: ReadonlyMap<number, ChildProcess>) {
  const ended = new Set<number>();
  let known: Programs = new Map();
  let last: Promise<unknown> = Promise.resolve();
  const find = async () => {
    const now = new Set(ended);
    ended.clear();
    const table = await programsNow();
    const begun = new Map(known);
    for (const [pid] of running(children)) {
      const program = table.get(pid);
      // While the app has not heard of its end, the pid can be no other program's.
      if (program !== undefined) begun.set(pid, program);
    }
    known = familyOf(table, begun, now);
    return known;
  };
  const look = () => {
    const looked = last.then(find);
    last = looked.catch(() => undefined);
    return looked;
  };
  /** Looks at once as the program `pid` ended, as its group is known by those left in it later. */
  const over = (pid: number) => {
    ended.add(pid);
    return look();
  };
  return { look, over };
}

/** Stops every program `look` finds where it stands, so none starts another as they are killed. */
async function heldStill(look: () => Promise<Programs>): Promise<Programs> {
  const held = new Set<number>();
  const goOn = inTime(STILL_WITHIN_MS);
  try {
    for (;;) {
      const family = await look();
      const moving = [...family].flatMap(([pid, { still }]) => (still ? [] : [pid]));
      if (moving.length === 0 || !goOn()) return family;
      signal(moving, "SIGSTOP");
      for (const pid of moving) held.add(pid);
    }
  } catch (error) {
    // None may stand still for good.
    signal(held, "SIGKILL");
    throw error;
  }
}

/** Ends `child` and what it started on Windows, and tells whether its tool did so. */
async function treeEnded(pid: number, child: ChildProcess, env: NodeJS.ProcessEnv) {
  const { command, args } = endTree(env, pid);
  try {
    await run(command, args, { env, timeout: GONE_WITHIN_MS });
    return true;
  } catch {
    // It fails too for a program that has just ended. Any other the app ends alone.
    return isOver(child) || !child.kill();
  }
}

async function endTrees(children: ReadonlyMap<number, ChildProcess>, env: NodeJS.ProcessEnv) {
  const trees = running(children).map(([pid, child]) => treeEnded(pid, child, env));
  const ended = await Promise.all(trees);
  const goOn = inTime(GONE_WITHIN_MS);
  while (running(children).length > 0) {
    if (!goOn()) throw stillRuns();
    await setTimeout(LOOK_MS);
  }
  // What it started may run on.
  if (ended.includes(false)) throw stillRuns();
}

/** Keeps the programs of one turn. Windows lists no parents here, so there its own tool ends them. */
export function agentPrograms(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): AgentPrograms {
  const children = new Map<number, ChildProcess>();
  const ends: Promise<unknown>[] = [];
  const { look, over } = finder(children);
  const killAll = async () => {
    let family = await heldStill(look);
    const goOn = inTime(GONE_WITHIN_MS);
    while (family.size > 0) {
      if (!goOn()) throw stillRuns();
      signal(family.keys(), "SIGKILL");
      await setTimeout(LOOK_MS);
      family = await look();
    }
  };
  const kill = async () => {
    if (children.size === 0) return;
    if (platform === "win32") return endTrees(children, env);
    try {
      await killAll();
    } catch (error) {
      // Without the system's list the app still knows the groups it started.
      for (const [, child] of running(children)) endGroup(child, { platform, env: {} });
      throw error;
    }
  };
  return {
    started: (child) => {
      const { pid } = child;
      if (pid === undefined) return;
      children.set(pid, child);
      if (platform === "win32") return;
      child.once("exit", () => {
        const looked = over(pid);
        ends.push(looked);
        // `endLeft` tells of a look that failed.
        looked.catch(() => undefined);
      });
    },
    look: async () => {
      if (platform !== "win32" && children.size > 0) await look();
    },
    endLeft: async () => {
      // One that ended by itself may have left a program on purpose, such as its own update.
      if (![...children.values()].some((child) => child.signalCode === "SIGKILL")) return;
      await Promise.all(ends);
      await kill();
    },
    kill,
  };
}
