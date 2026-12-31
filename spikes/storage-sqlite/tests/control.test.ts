import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { bunTestEnv, expected, nodeTestArgs } from "../control.ts";

const runner = "Bun" in globalThis ? "bun" : "node";
const file = "failing-test.ts";

function run(t: TestContext, problem?: string, settings: NodeJS.ProcessEnv = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "sqlite-control-"));
  t.after(() => rmSync(cwd, { recursive: true }));
  const source = problem ? "other-error.ts" : "../failing-test.ts";
  copyFileSync(join(import.meta.dirname, source), join(cwd, file));
  copyFileSync(join(import.meta.dirname, "../control.ts"), join(cwd, "control.ts"));
  const args = runner === "bun" ? ["test", `./${file}`] : nodeTestArgs(file);
  const env = {
    ELECTRON_RUN_AS_NODE: "1",
    SystemRoot: process.env["SystemRoot"],
    HOME: cwd,
    TEMP: cwd,
    TMP: cwd,
    TMPDIR: cwd,
    SAMPLE_FAILURE: problem,
    ...settings,
  };
  const result = spawnSync(process.execPath, args, {
    cwd,
    encoding: "utf8",
    env: runner === "bun" ? bunTestEnv(file, env) : env,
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
  if (runner === "bun") {
    const seconds = result.stderr.replace(/\[[\d.]+ms\]/g, "[1.25s]");
    assert.equal(expected({ ...result, stderr: seconds }, false, runner), true);
  }
});

await test("agent settings and colored output keep both control results visible", (t) => {
  const result = run(t, undefined, { FORCE_COLOR: "1", CLAUDECODE: "1", AGENT: "1", REPL_ID: "1" });
  assert.equal(expected(result, false, runner), true, result.stdout + result.stderr);
  if (runner === "bun") {
    for (const extra of ["skip", "todo"]) {
      const stderr = result.stderr + "\n 1 " + extra + "\n";
      assert.equal(expected({ ...result, stderr }, false, runner), false);
    }
  }
});

for (const problem of [
  "load error",
  "missing pass",
  "suite instead of test",
  "wrong pass",
  "wrong failure",
  "unrelated error",
  "other assertion",
  "misleading message",
  "misleading fields",
  "quoted assertion",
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
  assert.equal(expected({ ...result, status: null }, false, runner), false);
  assert.equal(expected({ ...result, signal: "SIGTERM" }, false, runner), false);
  assert.equal(expected({ ...result, stdout: "", stderr: "" }, false, runner), false);
});
