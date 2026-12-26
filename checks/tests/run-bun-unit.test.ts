import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { findBunUnitFiles, planShards, shardFiles, unitTasks } from "../run-bun-unit.ts";

function touch(root: string, file: string): void {
  const full = join(root, file);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, "");
}

void test("findBunUnitFiles keeps bun-unit tests and skips Electron, spike and optional guard suites", () => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-bun-unit-"));
  try {
    for (const file of [
      "checks/tests/pins.test.ts",
      "apps/desktop/tests/scripts/e2e.test.ts",
      "apps/desktop/tests/renderer/frame.test.tsx",
      "apps/desktop/tests/storage/db.test.ts",
      "packages/core/tests/run.test.ts",
      "packages/harness-bridge/tests/codex.test.ts",
      "packages/browser-engine/tests/relay.test.ts",
      "packages/browser-engine/tests/guard/act.test.ts",
      "packages/resume-engine/tests/extract.test.ts",
      "spikes/codex-lockdown/tests/probe.test.ts",
    ]) {
      touch(root, file);
    }
    assert.deepEqual(findBunUnitFiles(root, false), [
      "apps/desktop/tests/scripts/e2e.test.ts",
      "checks/tests/pins.test.ts",
      "packages/browser-engine/tests/guard/act.test.ts",
      "packages/browser-engine/tests/relay.test.ts",
      "packages/resume-engine/tests/extract.test.ts",
    ]);
    assert.deepEqual(findBunUnitFiles(root, true), [
      "apps/desktop/tests/scripts/e2e.test.ts",
      "checks/tests/pins.test.ts",
      "packages/browser-engine/tests/relay.test.ts",
      "packages/resume-engine/tests/extract.test.ts",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("a shard runs each chosen file once even with a second checkout under dist", () => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-selection-"));
  const chosen = ["apps/sample/tests/card.test.tsx", "packages/sample/tests/name.test.ts"];
  try {
    for (const file of [...chosen, ...chosen.map((path) => `dist/copy/${path}`)]) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      copyFileSync(join(import.meta.dirname, "fixtures/selected-file.ts"), join(root, file));
    }
    const [task] = unitTasks(findBunUnitFiles(root, false), 1);
    assert.ok(task);
    const run = spawnSync(task.command, task.args, { cwd: root, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(readFileSync(join(root, "ran"), "utf8").trim().split("\n").toSorted(), chosen);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("shardFiles splits files across workers without dropping or repeating entries", () => {
  const files = ["a.test.ts", "b.test.ts", "c.test.ts", "d.test.ts", "e.test.ts"];
  const shards = shardFiles(files, 3);
  assert.equal(shards.length, 3);
  assert.deepEqual(shards.flat().toSorted(), files);
  assert.deepEqual(shardFiles(["a.test.ts"], 4), [["a.test.ts"]]);
  assert.deepEqual(shardFiles([], 4), []);
  assert.deepEqual(shardFiles(files, Number.NaN), [files]);
});

void test("planShards isolates heavy subprocess tests into concurrent shards and keeps other tests sequential", () => {
  const files = [
    "apps/desktop/tests/main/codex-settings.test.ts",
    "apps/desktop/tests/main/import-harness.test.ts",
    "apps/desktop/tests/main/opencode.test.ts",
    "apps/desktop/tests/main/provider-check.test.ts",
    "apps/desktop/tests/main/sign-in-file.test.ts",
    "apps/desktop/tests/main/forms.test.ts",
    "checks/tests/pins.test.ts",
    "packages/browser-engine/tests/relay.test.ts",
  ];
  const shards = planShards(files, 4);
  assert.deepEqual(shards.flatMap((shard) => shard.files).toSorted(), files.toSorted());
  const concurrent = shards.filter((shard) => shard.concurrent);
  const sequential = shards.filter((shard) => !shard.concurrent);
  assert.ok(concurrent.length >= 2);
  assert.ok(sequential.length >= 1);
  assert.deepEqual(concurrent.flatMap((shard) => shard.files).toSorted(), [
    "apps/desktop/tests/main/codex-settings.test.ts",
    "apps/desktop/tests/main/import-harness.test.ts",
    "apps/desktop/tests/main/provider-check.test.ts",
    "apps/desktop/tests/main/sign-in-file.test.ts",
  ]);
  assert.deepEqual(sequential.flatMap((shard) => shard.files).toSorted(), [
    "apps/desktop/tests/main/forms.test.ts",
    "apps/desktop/tests/main/opencode.test.ts",
    "checks/tests/pins.test.ts",
    "packages/browser-engine/tests/relay.test.ts",
  ]);
});

void test("a set number of cores runs the same files, one test at a time in each process", () => {
  const files = [
    "apps/desktop/tests/main/codex-settings.test.ts",
    "apps/desktop/tests/main/import-harness.test.ts",
    "apps/desktop/tests/main/forms.test.ts",
    "checks/tests/pins.test.ts",
  ];
  const paths = files.map((file) => `./${file}`).toSorted();
  for (const cores of [undefined, 1, 3]) {
    const tasks = unitTasks(files, cores);
    const ran = tasks.flatMap((task) => task.args.filter((arg) => arg.endsWith(".test.ts")));
    assert.deepEqual(ran.toSorted(), paths);
    assert.equal(
      tasks.some((task) => task.args.includes("--concurrent")),
      cores === undefined,
    );
  }
});
