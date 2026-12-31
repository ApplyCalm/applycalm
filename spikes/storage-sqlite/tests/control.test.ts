import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { expected, nodeTestArgs } from "../control.ts";

const runner = "Bun" in globalThis ? "bun" : "node";
const file = "failing-test.ts";

function run(t: TestContext, problem?: string, color = false) {
  const cwd = mkdtempSync(join(tmpdir(), "sqlite-control-"));
  t.after(() => rmSync(cwd, { recursive: true }));
  const source = problem ? "other-error.ts" : "../failing-test.ts";
  copyFileSync(join(import.meta.dirname, source), join(cwd, file));
  copyFileSync(join(import.meta.dirname, "../control.ts"), join(cwd, "control.ts"));
  const args = runner === "bun" ? ["test", `./${file}`] : nodeTestArgs(file);
  const result = spawnSync(process.execPath, args, {
    cwd,
    encoding: "utf8",
    env: { ELECTRON_RUN_AS_NODE: "1", SAMPLE_FAILURE: problem, FORCE_COLOR: color ? "1" : "0" },
    timeout: 10_000,
  });
  if (result.error) throw result.error;
  assert.equal(result.signal, null);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  return result;
}

await test("the runner reports both control tests and the deliberate assertion", (t) => {
  const result = run(t);
  assert.equal(expected(result, false, runner), true, result.stdout + result.stderr);
  assert.equal(expected(result, true, runner), false);
});

await test("colored output still identifies the deliberate assertion", (t) => {
  const result = run(t, undefined, true);
  assert.equal(expected(result, false, runner), true, result.stdout + result.stderr);
});

for (const problem of [
  "load error",
  "missing pass",
  "wrong pass",
  "wrong failure",
  "unrelated error",
  "other assertion",
  "misleading message",
  "duplicate failure",
  "extra failure",
]) {
  await test(`exit 1 with ${problem} fails the control`, (t) => {
    assert.equal(expected(run(t, problem), false, runner), false);
  });
}

await test("only a completed run with the expected status counts", (t) => {
  const result = run(t);
  const success = { ...result, status: 0 };
  assert.equal(expected(success, true, runner), true);
  assert.equal(expected(success, false, runner), false);
  assert.equal(expected({ ...result, error: new Error("timeout") }, false, runner), false);
  assert.equal(expected({ ...result, signal: "SIGTERM", status: null }, false, runner), false);
  assert.equal(expected({ ...result, stdout: "", stderr: "" }, false, runner), false);
});
