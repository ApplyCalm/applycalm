// A force stop ends every program a turn started, however far down, and no other (T3_FEATURES §3).
import { expect, test } from "bun:test";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { agentPrograms, familyOf, programsIn } from "../../src/main/agent-programs.ts";
import { pidsOnce, plantAgent, runs, startBreeding } from "../stubborn-agent.ts";

/** Starts a made-up agent in a folder of its own, and gives its pids once all it starts run. */
async function agentIn(folder: string) {
  const at = join(folder, "pids");
  mkdirSync(at, { recursive: true });
  const child = spawn(plantAgent(at, process.execPath), [], { detached: true, stdio: "ignore" });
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

test("a program that just ended leaves its group to the agent for one look, unless its pid is another's", () => {
  const ended = new Set([50]);
  const left = listed(line("51 1 50", "09:00:01"));
  expect([...familyOf(left, new Map(), ended).keys()]).toEqual([51]);
  const reused = listed(line("50 1 50", "10:00:00"), line("51 50 50", "10:00:01"));
  expect([...familyOf(reused, new Map(), ended).keys()]).toEqual([]);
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

test("a program that began a second later than the last look said is the same one", () => {
  const known = new Map([[50, { began: Date.parse("Thu Dec 24 09:00:00 2026") }]]);
  for (const [began, kept] of [
    ["09:00:01", [50]],
    ["09:00:02", []],
  ] as const)
    expect([...familyOf(listed(line("50 1 50", began)), known).keys()]).toEqual([...kept]);
});

test("a program that has ended and waits for its parent is no program left to end", () => {
  expect([...programsIn(line("60 1 60", "09:00:00", "Z")).keys()]).toEqual([]);
});
