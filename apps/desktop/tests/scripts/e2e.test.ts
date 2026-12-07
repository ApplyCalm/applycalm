import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { clearOldRuns, selectE2eFiles } from "../../scripts/e2e.ts";

const ALL = ["first-run.e2e.ts", "held.e2e.ts", "profile.e2e.ts"];

void test("selectE2eFiles returns all e2e files in order when no filter is passed", () => {
  assert.deepEqual(selectE2eFiles(ALL, []), ALL);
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
    const { pid: ended } = spawnSync(process.execPath, ["-e", ""]);
    const live = `run-${String(process.pid)}`;
    for (const name of [`run-${String(ended)}`, live, "shots", "agent-picker"])
      mkdirSync(join(root, name));
    assert.deepEqual(clearOldRuns(root), [`run-${String(ended)}`]);
    assert.deepEqual(readdirSync(root).toSorted(), ["agent-picker", live, "shots"].toSorted());
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("clearOldRuns has nothing to remove before the first run", () => {
  assert.deepEqual(clearOldRuns(join(tmpdir(), "applycalm-no-e2e-runs")), []);
});
