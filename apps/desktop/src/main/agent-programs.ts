// The programs of one turn's agent, for a force stop to end when they don't answer a stop: those
// its harness started, and every program those started. Each is known by the process that started
// it, never by its name (T3_FEATURES §3).
import { type ChildProcess, execFile } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import type { ToldPrograms } from "@applycalm/harness-bridge/turn-programs";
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
// Linux works out when a program began anew each time, and can be a second off. macOS keeps it.
const SAME_WITHIN_MS = 1000;
// How long a group with none of its known programs left is still sure to be the agent's.
const LATELY_MS = 5000;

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

export async function programsNow(): Promise<Programs> {
  const { stdout } = await run("ps", ["-A", ...COLUMNS], {
    env: { PATH: "/bin:/usr/bin", LC_ALL: "C" },
    maxBuffer: 16 * 1024 * 1024,
    timeout: GONE_WITHIN_MS,
  });
  return programsIn(stdout);
}

const withinOf = (platform: NodeJS.Platform) => (platform === "linux" ? SAME_WITHIN_MS : 0);

interface FamilyOptions {
  readonly lately?: ReadonlySet<number>;
  readonly platform?: NodeJS.Platform;
}

/**
 * The programs in `table` that are the agent's: those of `known` that still run, every program one
 * of these started, and every program in a group with one of these. The agent leads a session of its
 * own, so no other's program is in such a group, and no other's gets its number while one of it
 * runs. The groups `lately` known to be the agent's count too, though none known runs in them now.
 */
export function familyOf(
  table: Programs,
  known: ReadonlyMap<number, Pick<Program, "began">>,
  { lately = new Set(), platform = process.platform }: FamilyOptions = {},
): Programs {
  const family = new Map<number, Program>();
  const groups = new Set([...lately].filter((group) => !table.has(group)));
  const within = withinOf(platform);
  const add = (pid: number, program: Program) => {
    family.set(pid, program);
    groups.add(program.group);
  };
  for (const [pid, { began }] of known) {
    const program = table.get(pid);
    if (program && Math.abs(program.began - began) <= within) add(pid, program);
  }
  let before = -1;
  while (family.size > before) {
    before = family.size;
    for (const [pid, program] of table)
      if (family.has(program.parent) || groups.has(program.group)) add(pid, program);
  }
  return family;
}

/** A program was among those to end that can't be the agent's, so the family was found wrong. */
class NotTheAgents extends Error {
  constructor() {
    super("A program that is not the agent's was among those to end");
  }
}

interface Turn {
  /** The app's own pid. */
  readonly self: number;
  /** When the first program of the turn began, at the latest a moment before it did. */
  readonly first: number;
}

/**
 * The safety belt of a force stop: whether every program in `family` may be ended, whatever put it
 * there. Never pid 0 or 1, the app, one of its parents, a program in the app's own group or one that
 * began before the turn's first program. A `table` without the app can't tell, so it allows none.
 */
export function mayEnd(table: Programs, family: Programs, { self, first }: Turn): boolean {
  const own = table.get(self);
  if (own === undefined) return false;
  const never = new Set([0, 1]);
  for (let pid = self; !never.has(pid); pid = table.get(pid)?.parent ?? 0) never.add(pid);
  return [...family].every(
    ([pid, { group, began }]) => !never.has(pid) && group !== own.group && began >= first,
  );
}

const isOver = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null;

const running = (children: ReadonlyMap<number, ChildProcess>) =>
  [...children].filter(([, child]) => !isOver(child));

const inTime = (ms: number) => {
  const late = performance.now() + ms;
  return () => performance.now() < late;
};

const stillRuns = () => new Error("A program of the agent did not end");

type Send = (pid: number, name: "SIGSTOP" | "SIGCONT" | "SIGKILL") => void;

function signal(send: Send, pids: Iterable<number>, name: Parameters<Send>[1]): void {
  for (const pid of pids) {
    try {
      send(pid, name);
    } catch (error) {
      // It ended meanwhile, or is one the app may not end, which the next look still finds.
      const code = error instanceof Error && "code" in error ? error.code : undefined;
      if (code !== "ESRCH" && code !== "EPERM") throw error;
    }
  }
}

/** What the app reads of its system and does in it. */
interface System {
  readonly platform: NodeJS.Platform;
  /** The programs that run. */
  readonly list: () => Promise<Programs>;
  /** The time that has gone by. */
  readonly now: () => number;
  /** The app's own pid. */
  readonly self: number;
  readonly send: Send;
}

const HERE: Omit<System, "platform"> = {
  list: programsNow,
  now: () => performance.now(),
  self: process.pid,
  send: (pid, name) => process.kill(pid, name),
};

/** What a look found: the agent's programs, and whether all of them may be ended. */
interface Found {
  readonly family: Programs;
  readonly safe: boolean;
}

/** Finds the programs of `children`, one look after the other, so none undoes a newer one. */
function finder(
  children: ReadonlyMap<number, ChildProcess>,
  { platform, list, now, self }: System,
) {
  // When each group was last known to be the agent's. A look that failed takes none away.
  const groups = new Map<number, number>();
  // When each child began: as the system lists it, or until then just before the app was told of it.
  const starts = new Map<number, number>();
  let known: Programs = new Map();
  let last: Promise<unknown> = Promise.resolve();
  /** Forgets each group no program is left in, and one whose number another program has. */
  const forget = (table: Programs, at: number) => {
    const left = new Set([...table.values()].map(({ group }) => group));
    for (const [group, since] of groups)
      if (since < at && (!left.has(group) || table.has(group))) groups.delete(group);
  };
  const find = async (): Promise<Found> => {
    const at = now();
    const lately = [...groups].flatMap(([group, since]) => (at - since < LATELY_MS ? [group] : []));
    const table = await list();
    const begun = new Map(known);
    for (const [pid] of running(children)) {
      const program = table.get(pid);
      // While the app has not heard of its end, the pid can be no other program's.
      if (program === undefined) continue;
      begun.set(pid, program);
      starts.set(pid, program.began);
    }
    known = familyOf(table, begun, { lately: new Set(lately), platform });
    forget(table, at);
    for (const { group } of known.values()) groups.set(group, at);
    const first = Math.min(...starts.values()) - withinOf(platform);
    return { family: known, safe: mayEnd(table, known, { self, first }) };
  };
  const look = () => {
    const looked = last.then(find);
    last = looked.catch(() => undefined);
    return looked;
  };
  /** Notes that the child `pid` began just now. The system's list says it to the second. */
  const began = (pid: number) => starts.set(pid, Date.now() - 1000);
  /** Looks at once as the program `pid` ended, as its group is known by those left in it later. */
  const over = (pid: number) => {
    groups.set(pid, now());
    return look();
  };
  /** Whether programs run in a group that was the agent's, too long ago to be sure of it now. */
  const unsure = () => [...groups.values()].some((since) => now() - since >= LATELY_MS);
  return { look, began, over, unsure };
}

/** Stops every program `look` finds where it stands, so none starts another as they are killed. */
async function heldStill(look: () => Promise<Programs>, send: Send): Promise<Programs> {
  const held = new Set<number>();
  const goOn = inTime(STILL_WITHIN_MS);
  try {
    for (;;) {
      const family = await look();
      const moving = [...family].flatMap(([pid, { still }]) => (still ? [] : [pid]));
      if (moving.length === 0 || !goOn()) return family;
      signal(send, moving, "SIGSTOP");
      for (const pid of moving) held.add(pid);
    }
  } catch (error) {
    // None may stand still for good. One that may be another's goes on as it was.
    signal(send, held, error instanceof NotTheAgents ? "SIGCONT" : "SIGKILL");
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
  here: Partial<Omit<System, "platform">> = {},
): AgentPrograms {
  const system = { ...HERE, ...here, platform };
  const { send } = system;
  const children = new Map<number, ChildProcess>();
  const { look, began, over, unsure } = finder(children, system);
  /** The agent's programs, none of which is given when one of them may not be ended. */
  const toEnd = async () => {
    const { family, safe } = await look();
    if (!safe) throw new NotTheAgents();
    return family;
  };
  const killAll = async () => {
    let family = await heldStill(toEnd, send);
    const goOn = inTime(GONE_WITHIN_MS);
    while (family.size > 0) {
      if (!goOn()) throw stillRuns();
      signal(send, family.keys(), "SIGKILL");
      await setTimeout(LOOK_MS);
      family = await toEnd();
    }
    if (unsure()) throw stillRuns();
  };
  const kill = async () => {
    if (children.size === 0) return;
    if (platform === "win32") return endTrees(children, env);
    try {
      await killAll();
    } catch (error) {
      // Without the system's list the app still knows the groups it started.
      for (const [pid, child] of running(children)) {
        if (!(error instanceof NotTheAgents)) signal(send, [-pid], "SIGKILL");
        // A Mac refuses a group whose first program has ended and still waits for its parent.
        child.kill("SIGKILL");
      }
      throw error;
    }
  };
  return {
    started: (child) => {
      const { pid } = child;
      if (pid === undefined) return;
      children.set(pid, child);
      began(pid);
      if (platform === "win32") return;
      child.once("exit", () => {
        // A look that failed keeps the group for the next one, and `kill` fails when it cannot look.
        over(pid).catch(() => undefined);
      });
    },
    look: async () => {
      if (platform !== "win32" && children.size > 0) await look();
    },
    endLeft: async () => {
      // One that ended by itself may have left a program on purpose, such as its own update.
      if (![...children.values()].some((child) => child.signalCode === "SIGKILL")) return;
      await kill();
    },
    kill,
  };
}
