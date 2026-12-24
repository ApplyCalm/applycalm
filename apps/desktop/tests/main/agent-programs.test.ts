// A force stop ends every program a turn started, however far down, and no other (T3_FEATURES §3).
import { expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentPrograms, familyOf, programsIn } from "../../src/main/agent-programs.ts";
import { pidsOnce, plantAgent } from "../stubborn-agent.ts";

const runs = (pid: number): boolean => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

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

test("a pid the system gave to another program since is not the agent's", () => {
  const before = programsIn([line("50 1 50", "09:00:00"), line("51 50 51", "09:00:01")].join("\n"));
  const known = familyOf(before, new Set([50]), new Map([[50, "Thu Dec 24 09:00:00 2026"]]));
  expect([...known.keys()]).toEqual([50, 51]);
  // Another program leads a group 50 now, and another has the pid the agent's own child had.
  const after = programsIn(
    [
      line("50 1 50", "10:00:00"),
      line("51 1 51", "10:00:01"),
      line("52 50 50", "10:00:02"),
      line("53 51 51", "10:00:03"),
    ].join("\n"),
  );
  expect([...familyOf(after, new Set([50]), known).keys()]).toEqual([]);
});

test("a program that has ended and waits for its parent is no program left to end", () => {
  expect([...programsIn(line("60 1 60", "09:00:00", "Z")).keys()]).toEqual([]);
});
