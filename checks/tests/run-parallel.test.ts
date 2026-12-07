import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { runAll, runInOwnTemp, type Task } from "../run-parallel.ts";

const FIXTURE = resolve(import.meta.dirname, "fixtures", "echo-exit.ts");
const LEAVES = resolve(import.meta.dirname, "fixtures", "leave-temp.ts");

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
  const stayed = existsSync(left);
  rmSync(left, { recursive: true, force: true });
  assert.equal(result?.code, 0);
  assert.match(left, /applycalm-left-/);
  assert.equal(stayed, false);
});
