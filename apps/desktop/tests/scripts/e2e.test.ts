import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { clearOldRuns, codeOf, runFile, selectE2eFiles } from "../../scripts/e2e.ts";

type Active = Parameters<typeof runFile>[2];

const LIMIT = { timeout: 20_000 };
// It counts from a program's start, which takes longer than half a second on a busy Mac.
const TIME_MS = 3_000;
const ALL = ["first-run.e2e.ts", "held.e2e.ts", "profile.e2e.ts"];

void test("selectE2eFiles returns functional e2e files in order when no filter is passed and keeps measured on demand", () => {
  assert.deepEqual(selectE2eFiles([...ALL, "measured.e2e.ts"], []), ALL);
  assert.deepEqual(selectE2eFiles([...ALL, "measured.e2e.ts"], ["measured"]), ["measured.e2e.ts"]);
});

void test("selectE2eFiles matches requested basenames or stems without duplicates", () => {
  assert.deepEqual(selectE2eFiles(ALL, ["held", "profile.e2e.ts", "held"]), [
    "held.e2e.ts",
    "profile.e2e.ts",
  ]);
});

void test("selectE2eFiles throws when a requested filter matches no e2e file", () => {
  assert.throws(() => selectE2eFiles(ALL, ["nonexistent"]), /No e2e test matches "nonexistent"/);
});

// A failed run keeps its folder for a look, and each one holds an app's data: up to 100 MB.
void test("clearOldRuns removes the folders of runs that ended, and keeps a live run's and the pictures", () => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-e2e-runs-"));
  try {
    const { pid } = spawnSync(process.execPath, ["--version"]);
    assert.ok(pid > 0, "the process that ends at once never started");
    const [ended, live] = [`run-${String(pid)}`, `run-${String(process.pid)}`];
    const kept = [live, "shots", "agent-picker", `${ended}-notes`, `old-${ended}`];
    for (const name of [ended, ...kept]) mkdirSync(join(root, name));
    writeFileSync(join(root, ended, "workspace.sqlite"), "");
    assert.deepEqual(clearOldRuns(root), [ended]);
    assert.deepEqual(readdirSync(root).toSorted(), kept.toSorted());
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// No process has the number 0 or one past the largest a process may have.
void test("clearOldRuns leaves a folder whose number no process can have", () => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-e2e-runs-"));
  try {
    const names = ["run-0", "run-2147483648", "run-99999999999", `run-${"9".repeat(250)}`];
    for (const name of names) mkdirSync(join(root, name));
    assert.deepEqual(clearOldRuns(root), []);
    assert.deepEqual(readdirSync(root).toSorted(), names.toSorted());
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("clearOldRuns has nothing to remove before the first run", () => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-e2e-runs-"));
  try {
    assert.deepEqual(clearOldRuns(join(root, "e2e")), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// On 2026-12-23 a file hung on GitHub for 52 minutes, and its output, which names its tests, was lost.
void test("runFile stops a file that never ends, says so and fails it", LIMIT, async (t) => {
  // Node runs no test file from inside another one while this is set.
  const context = process.env["NODE_TEST_CONTEXT"];
  if (context !== undefined) {
    delete process.env["NODE_TEST_CONTEXT"];
    t.after(() => {
      process.env["NODE_TEST_CONTEXT"] = context;
    });
  }
  const file = join(import.meta.dirname, "fixtures", "never-ends.ts");
  const entry = { name: "never.e2e.ts", file, limitMs: TIME_MS };
  const result = await runFile(process.execPath, entry, new Set(), false);
  assert.notEqual(result.code, 0);
  assert.match(result.output, /never\.e2e\.ts was still running after 3 s, and was stopped/);
});

async function ranFor(
  file: "shared" | "detached",
  limitMs: number,
  look: (ran: ReturnType<typeof runFile>, active: Active) => Promise<void>,
) {
  const program = join(import.meta.dirname, "fixtures", "leave-child.ts");
  const active: Active = new Set();
  const entry = { name: "left.e2e.ts", file, limitMs };
  await look(runFile(program, entry, active, false), active);
  assert.equal(active.size, 0);
}

const LEFT = /left\.e2e\.ts left a program that could not be stopped/;

void test(
  "a file that ended well and left a program at work past its time fails",
  LIMIT,
  async () => {
    await ranFor("shared", TIME_MS, async (ran, [run]) => {
      assert.ok(run);
      assert.deepEqual(await once(run.child, "exit"), [0, null]);
      const { code, output } = await ran;
      assert.match(output, /left\.e2e\.ts was still running after 3 s, and was stopped/);
      assert.doesNotMatch(output, LEFT);
      assert.equal(code, 1);
    });
  },
);

void test(
  "a file whose program made a group of its own and holds the output fails, and the run goes on",
  LIMIT,
  async () => {
    await ranFor("detached", 60_000, async (ran, [run]) => {
      assert.ok(run?.child.stdout);
      const ended = once(run.child, "exit");
      const lines = createInterface({ input: run.child.stdout });
      const [line]: unknown[] = await once(lines, "line");
      lines.close();
      const pid = Number(/^pid ([1-9]\d*)$/.exec(String(line))?.[1]);
      assert.ok(Number.isSafeInteger(pid) && pid > 1);
      try {
        assert.deepEqual(await ended, [0, null]);
        run.stop();
        const { code, output } = await ran;
        assert.match(output, LEFT);
        assert.equal(code, 1);
      } finally {
        process.kill(pid, "SIGKILL");
      }
    });
  },
);

void test("a file passes only when it ended with 0, in time, and nothing it started is left", () => {
  const well = { code: 0, signal: null, late: false, left: false };
  assert.equal(codeOf(well), 0);
  assert.equal(codeOf({ ...well, late: true }), 1);
  assert.equal(codeOf({ ...well, left: true }), 1);
  assert.equal(codeOf({ ...well, code: 7, left: true }), 7);
  assert.equal(codeOf({ ...well, code: null, signal: "SIGKILL" }), 137);
  assert.equal(codeOf({ ...well, code: null }), 1);
});
