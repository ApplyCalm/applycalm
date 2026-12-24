// A force stop ends every program a turn started, however far down, and no other (T3_FEATURES §3).
import { expect, test } from "bun:test";
import { ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import {
  agentPrograms,
  familyOf,
  mayEnd,
  programsIn,
  programsNow,
} from "../../src/main/agent-programs.ts";
import {
  pidOnce,
  pidsOnce,
  plantAgent,
  runs,
  startBreeding,
  startHanding,
} from "../stubborn-agent.ts";

/** Starts a made-up agent in a folder of its own, and gives its pids once all it starts run. */
async function agentIn(folder: string, programs?: ReturnType<typeof agentPrograms>) {
  const at = join(folder, "pids");
  mkdirSync(at, { recursive: true });
  const child = spawn(plantAgent(at, process.execPath), [], { detached: true, stdio: "ignore" });
  programs?.started(child);
  return { child, pids: await pidsOnce(at) };
}

/** Runs `body` in a temporary folder, whose removal ends any made-up agent still in it. */
async function inFolder(body: (folder: string) => Promise<void>): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), "agent-programs-"));
  try {
    await body(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test("a force stop ends the agent and all it started, and leaves a program it did not", () =>
  inFolder(async (folder) => {
    const mine = await agentIn(join(folder, "mine"));
    const other = await agentIn(join(folder, "other"));
    const programs = agentPrograms();
    programs.started(mine.child);
    await programs.kill();
    expect(mine.pids.filter(runs)).toEqual([]);
    expect(other.pids.filter(runs)).toEqual([...other.pids]);
    // A second press finds nothing left to end.
    await programs.kill();
    expect(other.pids.filter(runs)).toEqual([...other.pids]);
  }));

test("a force stop still finds what the agent started once the agent itself is gone", () =>
  inFolder(async (folder) => {
    const { child, pids } = await agentIn(join(folder, "mine"));
    const programs = agentPrograms();
    programs.started(child);
    await programs.look();
    const gone = new Promise((done) => child.once("exit", done));
    child.kill("SIGKILL");
    await gone;
    expect(pids.filter(runs)).toHaveLength(pids.length - 1);
    await programs.kill();
    expect(pids.filter(runs)).toEqual([]);
  }));

/** The system's list, which cannot be read at the looks `failing` counts from the first, 1. */
function listFailing(...failing: readonly number[]) {
  let looks = 0;
  return () => {
    looks += 1;
    return failing.includes(looks) ? Promise.reject(new Error("No list")) : programsNow();
  };
}

/** Ends `child` as a harness does with an agent that takes no stop. */
async function killed(child: ReturnType<typeof spawn>) {
  const gone = new Promise((done) => child.once("exit", done));
  child.kill("SIGKILL");
  await gone;
}

test("what a killed agent left is ended though the app could not look as the agent ended", () =>
  inFolder(async (folder) => {
    const { child, pids } = await agentIn(join(folder, "mine"));
    const programs = agentPrograms(process.platform, process.env, { list: listFailing(2) });
    programs.started(child);
    await programs.look();
    await killed(child);
    await programs.endLeft();
    expect(pids.filter(runs)).toEqual([]);
  }));

test("the group of an ended agent is still known after a look at its end failed", () =>
  inFolder(async (folder) => {
    const programs = agentPrograms(process.platform, process.env, { list: listFailing(1) });
    const { child, pids } = await agentIn(join(folder, "mine"), programs);
    await killed(child);
    await programs.endLeft();
    // The one in a session of its own was never seen while its parent ran.
    const [agent, beside, , orphan] = pids;
    expect([agent, beside, orphan].filter((pid) => pid === undefined || runs(pid))).toEqual([]);
  }));

test("the end of what a killed agent left fails while the app cannot list the programs", () =>
  inFolder(async (folder) => {
    const programs = agentPrograms(process.platform, process.env, { list: listFailing(1, 2) });
    const { child } = await agentIn(join(folder, "mine"), programs);
    await killed(child);
    const outcome = await programs.endLeft().catch((error: unknown) => error);
    expect(outcome).toEqual(new Error("No list"));
  }));

/** Looks at an agent, then lets a group of it end but for one program, which it starts as its last act. */
async function handedOver(folder: string, programs: ReturnType<typeof agentPrograms>) {
  const at = join(folder, "pids");
  mkdirSync(at);
  programs.started(startHanding(at));
  const [leader, hander] = [await pidOnce(at, "leader"), await pidOnce(at, "hander")];
  await programs.look();
  writeFileSync(join(at, "go"), "");
  const heir = await pidOnce(at, "heir");
  while (runs(leader) || runs(hander)) await setImmediate();
  return heir;
}

test("a force stop ends a program whose starter, the last one known in its group, has ended", () =>
  inFolder(async (folder) => {
    const programs = agentPrograms();
    const heir = await handedOver(folder, programs);
    expect(runs(heir)).toBe(true);
    await programs.kill();
    expect(runs(heir)).toBe(false);
  }));

test("a force stop leaves a group last known long ago, which may be another's by now, and says so", () =>
  inFolder(async (folder) => {
    let late = 0;
    const programs = agentPrograms(process.platform, process.env, {
      now: () => performance.now() + late,
    });
    const heir = await handedOver(folder, programs);
    late = 5000;
    const outcome = await programs.kill().catch((error: unknown) => error);
    expect(outcome).toEqual(new Error("A program of the agent did not end"));
    expect(runs(heir)).toBe(true);
  }));

const line = (ids: string, began: string, state = "S") =>
  `${ids} ${state} Thu Dec 24 ${began} 2026`;

const listed = (...lines: readonly string[]) => programsIn(lines.join("\n"));

test("a pid the system gave to another program since is not the agent's", () => {
  const before = listed(line("50 1 50", "09:00:00"), line("51 50 51", "09:00:01"));
  const known = familyOf(
    before,
    new Map([[50, { began: Date.parse("Thu Dec 24 09:00:00 2026") }]]),
  );
  expect([...known.keys()]).toEqual([50, 51]);
  // Another program leads a group 50 now, and another has the pid the agent's own child had.
  const after = listed(
    line("50 1 50", "10:00:00"),
    line("51 1 51", "10:00:01"),
    line("52 50 50", "10:00:02"),
    line("53 51 51", "10:00:03"),
  );
  expect([...familyOf(after, known).keys()]).toEqual([]);
  // That other program ended too, and what it started runs on in its group.
  const later = listed(line("52 1 50", "10:00:02"), line("53 1 51", "10:00:03"));
  expect([...familyOf(later, known).keys()]).toEqual([]);
});

test("a program is the agent's while one known to be in its group still runs", () => {
  const before = listed(line("50 1 50", "09:00:00"), line("51 50 50", "09:00:01"));
  const known = familyOf(
    before,
    new Map([[50, { began: Date.parse("Thu Dec 24 09:00:00 2026") }]]),
  );
  // The first program of the group ended, and so did the one that started 52.
  const after = listed(line("51 1 50", "09:00:01"), line("52 1 50", "09:00:02"));
  expect([...familyOf(after, known).keys()]).toEqual([51, 52]);
  // So it is in a group that a program the agent started leads.
  const apart = listed(line("51 1 51", "09:00:01"), line("60 1 51", "09:00:02"));
  expect([...familyOf(apart, known).keys()]).toEqual([51, 60]);
});

test("a group known a moment ago is the agent's, unless its number is another program's", () => {
  const lately = new Set([50]);
  const left = listed(line("51 1 50", "09:00:01"));
  expect([...familyOf(left, new Map(), { lately }).keys()]).toEqual([51]);
  const reused = listed(line("50 1 50", "10:00:00"), line("51 50 50", "10:00:01"));
  expect([...familyOf(reused, new Map(), { lately }).keys()]).toEqual([]);
});

test("a force stop ends an agent that keeps starting programs whose parent ends at once", () =>
  inFolder(async (folder) => {
    const at = join(folder, "pids");
    mkdirSync(at);
    const child = startBreeding(at);
    while (!existsSync(join(at, "breeder"))) await setImmediate();
    const programs = agentPrograms();
    programs.started(child);
    await programs.kill();
    // Each program it starts has the folder among its words.
    const running = execFileSync("/bin/ps", ["-A", "-ww", "-o", "state=,command="], {
      encoding: "utf8",
    });
    expect(running.split("\n").filter((said) => said.includes(at))).toEqual([]);
  }));

/** Plants a stand-in for the program that ends a tree on Windows, and the variables that find it. */
function plantTaskkill(folder: string, does: string): NodeJS.ProcessEnv {
  const program = join(folder, "C:\\Windows\\System32\\taskkill.exe");
  writeFileSync(program, `#!/bin/sh\n${does}\n`, { mode: 0o755 });
  return { PATH: `${folder}:/usr/bin:/bin` };
}

test("on Windows a force stop is over only once the agent has ended", () =>
  inFolder(async (folder) => {
    const env = plantTaskkill(folder, "sleep 0.2; kill -KILL -- -$2");
    const { child } = await agentIn(join(folder, "mine"));
    const programs = agentPrograms("win32", env);
    programs.started(child);
    await programs.kill();
    expect(child.signalCode).toBe("SIGKILL");
  }));

test("on Windows a force stop fails when the agent still runs, or what it started may", () =>
  inFolder(async (folder) => {
    const env = plantTaskkill(folder, "exit 1");
    // The first takes no other end either. The second does, but leaves what it started.
    const stubborn = await agentIn(join(folder, "mine"));
    const plain = spawn("/bin/sh", ["-c", "sleep 5"], { detached: true, stdio: "ignore" });
    for (const child of [stubborn.child, plain]) {
      const programs = agentPrograms("win32", env);
      programs.started(child);
      const outcome = await programs.kill().catch((error: unknown) => error);
      expect(outcome).toEqual(new Error("A program of the agent did not end"));
    }
    expect(plain.signalCode).toBe("SIGTERM");
  }));

test("a program that began a second later than the last look said is the same one on Linux alone", () => {
  const known = new Map([[50, { began: Date.parse("Thu Dec 24 09:00:00 2026") }]]);
  for (const [platform, began, kept] of [
    ["linux", "09:00:01", [50]],
    ["linux", "09:00:02", []],
    ["darwin", "09:00:00", [50]],
    ["darwin", "09:00:01", []],
  ] as const) {
    const family = familyOf(listed(line("50 1 50", began)), known, { platform });
    expect([...family.keys()]).toEqual([...kept]);
  }
});

test("a program that has ended and waits for its parent is no program left to end", () => {
  expect([...programsIn(line("60 1 60", "09:00:00", "Z")).keys()]).toEqual([]);
});

/** The app's own pid and that of the program it starts, in the made-up lists below. */
const [APP, CHILD] = [100, 500];

/** The app, in a group its shell 90 leads, and the agent 500 it started, with 501 of the agent's. */
const MADE_UP = [
  line("1 0 1", "08:00:00"),
  line("80 1 80", "08:00:00"),
  line("90 80 90", "08:00:00"),
  line(`${APP} 90 90`, "08:30:00"),
  line(`${CHILD} ${APP} ${CHILD}`, "09:00:00"),
  line(`501 ${CHILD} ${CHILD}`, "09:00:01"),
];

/**
 * Presses Force stop with a list that says `lines`, and gives what it answers and each signal it
 * asks for. The list is made up and nothing is sent, so no program on this computer hears of it.
 */
async function forcedOn(
  lines: readonly string[],
  platform: NodeJS.Platform,
  { ended = false, later = [] }: { ended?: boolean; later?: readonly string[] } = {},
) {
  const sent: string[] = [];
  let table = listed(...lines);
  /** The list after `name` came to `pid`, as a program obeys both signals. */
  const after = (pid: number, name: string) =>
    [...table].flatMap(([other, program]) => {
      if (other !== pid) return [[other, program] as const];
      return name === "SIGKILL" ? [] : [[other, { ...program, still: true }] as const];
    });
  const child = new ChildProcess();
  const kill = (name: string) => {
    sent.push(`child ${name}`);
    return true;
  };
  Object.defineProperties(child, {
    pid: { value: CHILD },
    exitCode: { value: ended ? 0 : null },
    signalCode: { value: null },
    kill: { value: kill },
  });
  const programs = agentPrograms(
    platform,
    {},
    {
      self: APP,
      list: async () => table,
      send: (pid, name) => {
        sent.push(`${pid} ${name}`);
        table = new Map([...after(pid, name), ...listed(...later)]);
      },
    },
  );
  programs.started(child);
  if (ended) child.emit("exit", 0, null);
  const outcome = await programs.kill().catch((error: unknown) => error);
  return { outcome, sent };
}

/** `MADE_UP` with the program whose line begins as `line` does in place of its own. */
const withLine = (changed: string) => {
  const pid = changed.split(" ")[0];
  return [...MADE_UP.filter((one) => one.split(" ")[0] !== pid), changed];
};

test("safety belt: each program that is never the agent's is refused by itself", () => {
  const table = listed(
    ...MADE_UP,
    line("0 0 0", "09:00:02"),
    line("300 1 90", "09:00:02"),
    line("301 1 301", "08:59:59"),
    line("302 1 302", "09:00:00"),
  );
  const first = Date.parse("Thu Dec 24 09:00:00 2026");
  const may = (pid: number) =>
    mayEnd(table, new Map([...table].filter(([one]) => one === pid || one === CHILD)), {
      self: APP,
      first,
    });
  /** The same with no start too old, so only who the program is counts. */
  const early = (pid: number) =>
    mayEnd(table, new Map([...table].filter(([one]) => one === pid)), { self: APP, first: 0 });
  expect([0, 1, 80, 90, APP, 300].map(early)).toEqual(Array(6).fill(false));
  expect([301, 302, 501].map(early)).toEqual([true, true, true]);
  expect([301, 302, 501].map(may)).toEqual([false, true, true]);
});

const REFUSED = new Error("A program that is not the agent's was among those to end");

for (const platform of ["darwin", "linux"] as const) {
  test(`safety belt on ${platform}: the agent's own programs are ended`, async () => {
    const { outcome, sent } = await forcedOn(MADE_UP, platform);
    expect(outcome).toBeUndefined();
    expect(sent).toEqual(["500 SIGSTOP", "501 SIGSTOP", "500 SIGKILL", "501 SIGKILL"]);
  });

  // Each list puts a program among the agent's that can't be one, by its parent or its group.
  for (const [what, lines] of [
    ["pid 0", [...MADE_UP, line("0 500 0", "09:00:02")]],
    ["pid 1", withLine(line("1 500 1", "09:00:02"))],
    ["the app itself", withLine(line(`${APP} 500 95`, "09:00:02"))],
    ["a parent of the app", withLine(line("80 500 80", "09:00:02"))],
    ["a program in the app's own group", [...MADE_UP, line("502 500 90", "09:00:02")]],
    ["a program that began before the agent", [...MADE_UP, line("502 500 502", "08:59:50")]],
  ] as const)
    test(`safety belt on ${platform}: with ${what} in the family, only the app's own child is ended`, async () => {
      const { outcome, sent } = await forcedOn(lines, platform);
      expect(sent).toEqual(["child SIGKILL"]);
      expect(outcome).toEqual(REFUSED);
    });

  test(`safety belt on ${platform}: a program held still goes on when a later look finds one that is not the agent's`, async () => {
    const later = [line("502 501 90", "09:00:02")];
    const { outcome, sent } = await forcedOn(MADE_UP, platform, { later });
    const held = ["500 SIGSTOP", "501 SIGSTOP", "500 SIGCONT", "501 SIGCONT"];
    expect(sent).toEqual([...held, "child SIGKILL"]);
    expect(outcome).toEqual(REFUSED);
  });

  test(`safety belt on ${platform}: a list without the app itself ends only the app's own child`, async () => {
    const without = MADE_UP.filter((one) => !one.startsWith(`${APP} `));
    const { outcome, sent } = await forcedOn(without, platform);
    expect(sent).toEqual(["child SIGKILL"]);
    expect(outcome).toEqual(REFUSED);
  });

  test(`safety belt on ${platform}: once the agent has ended, an older program in its group is left alone`, async () => {
    const left = MADE_UP.filter((one) => !one.startsWith(`${CHILD} `));
    const { outcome, sent } = await forcedOn(left, platform, { ended: true });
    expect(sent).toEqual([]);
    expect(outcome).toEqual(REFUSED);
  });
}
