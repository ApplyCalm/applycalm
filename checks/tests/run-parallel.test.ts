import assert from "node:assert/strict";
import { chmodSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, resolve } from "node:path";
import { test } from "node:test";
import { runAll, runInOwnTemp, type Task } from "../run-parallel.ts";

const FIXTURE = resolve(import.meta.dirname, "fixtures", "echo-exit.ts");
const LEAVES = resolve(import.meta.dirname, "fixtures", "leave-temp.ts");
const LOCKS = resolve(import.meta.dirname, "fixtures", "lock-temp.ts");

/** Checks that `printed` is one folder named as `name` says, in the runner's own temporary folder. */
function assertMadeInOwnTemp(printed: string, name: RegExp): void {
  assert.equal(dirname(dirname(printed)), resolve(tmpdir()));
  assert.match(basename(dirname(printed)), /^applycalm-tests-\w+$/);
  assert.match(basename(printed), name);
}

const childTask = (name: string, out: string, err: string, code: number): Task => ({
  name,
  command: process.execPath,
  args: [FIXTURE, out, err, String(code)],
});

void test("runAll succeeds when every command exits zero and keeps task order", async () => {
  const results = await runAll([
    childTask("first", "one", "", 0),
    childTask("second", "two", "", 0),
  ]);
  assert.deepEqual(
    results.map(({ name, code }) => ({ name, code })),
    [
      { name: "first", code: 0 },
      { name: "second", code: 0 },
    ],
  );
  assert.equal(results[0]?.output.trim(), "one");
  assert.equal(results[1]?.output.trim(), "two");
});

void test("runAll waits for every task and reports the failing task's exit code and output", async () => {
  const results = await runAll([childTask("ok", "fine", "", 0), childTask("bad", "", "broken", 2)]);
  assert.equal(results[0]?.code, 0);
  assert.equal(results[1]?.code, 2);
  assert.match(results[1]?.output ?? "", /broken/);
});

void test("runInOwnTemp removes the temporary folders its tasks leave", async () => {
  const [result] = await runInOwnTemp([
    { name: "leaves", command: process.execPath, args: [LEAVES] },
  ]);
  const left = result?.output.trim() ?? "";
  assert.equal(result?.code, 0);
  assertMadeInOwnTemp(left, /^applycalm-left-\w+$/);
  const stayed = { folder: existsSync(left), temp: existsSync(dirname(left)) };
  rmSync(left, { recursive: true, force: true });
  assert.deepEqual(stayed, { folder: false, temp: false });
});

void test("runAll reports a command that cannot start as a failed task, after the others end", async () => {
  const results = await runAll([
    { name: "missing", command: "/nonexistent/no-such-program", args: [] },
    childTask("ok", "fine", "", 0),
  ]);
  assert.equal(results[0]?.name, "missing");
  assert.notEqual(results[0]?.code, 0);
  assert.match(results[0]?.output ?? "", /no-such-program/);
  assert.equal(results[1]?.code, 0);
});

void test("runInOwnTemp keeps every task's result when it cannot remove its folder, and fails", async () => {
  const results = await runInOwnTemp([
    { name: "locks", command: process.execPath, args: [LOCKS] },
    childTask("broken", "", "broken", 2),
  ]);
  const locked = results[0]?.output.trim() ?? "";
  assertMadeInOwnTemp(locked, /^applycalm-locked-\w+$/);
  chmodSync(locked, 0o700);
  rmSync(locked, { recursive: true, force: true });
  const temp = dirname(locked);
  assert.match(temp, /\/applycalm-tests-[^/]+$/);
  rmSync(temp, { recursive: true, force: true });
  assert.deepEqual(
    results.map(({ name, code }) => ({ name, code })),
    [
      { name: "locks", code: 0 },
      { name: "broken", code: 2 },
      { name: "temporary folder", code: 1 },
    ],
  );
  assert.match(results[1]?.output ?? "", /broken/);
  assert.match(results[2]?.output ?? "", /applycalm-tests-/);
  assert.match(results[2]?.output ?? "", /\bE[A-Z]+\b/);
});
