// The programs of one turn's agent, for a force stop to end when they don't answer a stop: those
// its harness started, and every program those started. Each is known by the process that started
// it, never by its name (T3_FEATURES §3).
import { type ChildProcess, execFile } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import type { ToldPrograms } from "@applycalm/harness-bridge/turn-programs";
import { endGroup } from "./program-group.ts";

/** One running program. The system gives a pid out again, so `began` tells two apart. */
interface Program {
  readonly parent: number;
  readonly group: number;
  readonly began: string;
}

/** Programs by their pid, each with when it began. */
type Known = ReadonlyMap<number, string>;

export interface AgentPrograms extends ToldPrograms {
  /** Notes what the agent runs now, so a program whose parent ends as the turn stops is known. */
  readonly look: () => Promise<void>;
  /** Ends what an agent left running that its harness had to kill, as it had no way to do so. */
  readonly endLeft: () => Promise<void>;
  /** Ends all of them at once, and fails when one still runs after that. */
  readonly kill: () => Promise<void>;
}

// How long a program has to go once it is killed, and how often the app looks.
const GONE_WITHIN_MS = 2000;
const LOOK_MS = 20;

const LINE = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.+?)\s*$/u;
const COLUMNS = ["pid=", "ppid=", "pgid=", "state=", "lstart="].flatMap((name) => ["-o", name]);

/** The programs `ps` lists. One that has ended and waits for its parent runs no more. */
export function programsIn(listed: string): ReadonlyMap<number, Program> {
  const table = new Map<number, Program>();
  for (const line of listed.split("\n")) {
    const [, pid, parent, group, state, began] = LINE.exec(line) ?? [];
    if (began === undefined || state?.startsWith("Z")) continue;
    table.set(Number(pid), { parent: Number(parent), group: Number(group), began });
  }
  return table;
}

const run = promisify(execFile);

async function programsNow(): Promise<ReadonlyMap<number, Program>> {
  const { stdout } = await run("ps", ["-A", ...COLUMNS], {
    env: { PATH: "/bin:/usr/bin", LC_ALL: "C" },
    maxBuffer: 16 * 1024 * 1024,
    timeout: GONE_WITHIN_MS,
  });
  return programsIn(stdout);
}

/**
 * The programs in `table` that are the agent's: those of `known` that still run, those in a group
 * one of `leaders` began, and every program one of these started.
 */
export function familyOf(
  table: ReadonlyMap<number, Program>,
  leaders: ReadonlySet<number>,
  known: Known,
): Known {
  const family = new Map<number, string>();
  for (const [pid, began] of known) if (table.get(pid)?.began === began) family.set(pid, began);
  // A group outlives the program that began it, whose pid no other program gets until then.
  const theirs = (group: number) => leaders.has(group) && (family.has(group) || !table.has(group));
  for (const [pid, { group, began }] of table) if (theirs(group)) family.set(pid, began);
  let before = -1;
  while (family.size > before) {
    before = family.size;
    for (const [pid, { parent, began }] of table) if (family.has(parent)) family.set(pid, began);
  }
  return family;
}

const isOver = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null;

function killed(pid: number): void {
  try {
    process.kill(pid, "SIGKILL");
  } catch (error) {
    // It ended meanwhile, or is one the app may not end, which the next look still finds.
    const code = error instanceof Error && "code" in error ? error.code : undefined;
    if (code !== "ESRCH" && code !== "EPERM") throw error;
  }
}

/** Keeps the programs of one turn. Windows lists no parents here, so there its own tool ends them. */
export function agentPrograms(platform: NodeJS.Platform = process.platform): AgentPrograms {
  const children = new Map<number, ChildProcess>();
  let known: Known = new Map();
  const look = async () => {
    if (platform === "win32" || children.size === 0) return;
    const table = await programsNow();
    const begun = new Map(known);
    for (const [pid, child] of children) {
      const began = table.get(pid)?.began;
      // While the app has not heard of its end, the pid can be no other program's.
      if (began !== undefined && !isOver(child)) begun.set(pid, began);
    }
    known = familyOf(table, new Set(children.keys()), begun);
  };
  const killGroups = () => {
    const env = Object.fromEntries(
      Object.entries(process.env).flatMap(([name, value]) => (value ? [[name, value]] : [])),
    );
    for (const child of children.values()) if (!isOver(child)) endGroup(child, { platform, env });
  };
  const kill = async () => {
    if (platform === "win32") return killGroups();
    const late = performance.now() + GONE_WITHIN_MS;
    try {
      await look();
      while (known.size > 0) {
        if (performance.now() > late) throw new Error("A program of the agent did not end");
        for (const pid of known.keys()) killed(pid);
        await setTimeout(LOOK_MS);
        await look();
      }
    } catch (error) {
      // Without the system's list the app still knows the groups it started.
      killGroups();
      throw error;
    }
  };
  return {
    started: (child) => {
      if (child.pid !== undefined) children.set(child.pid, child);
    },
    look,
    endLeft: async () => {
      // One that ended by itself may have left a program on purpose, such as its own update.
      if ([...children.values()].some((child) => child.signalCode === "SIGKILL")) await kill();
    },
    kill,
  };
}
