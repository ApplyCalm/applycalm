import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { clearOldRuns, selectE2eFiles } from "../../scripts/e2e.ts";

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
    const { pid } = spawnSync(process.execPath, ["-e", ""]);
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
