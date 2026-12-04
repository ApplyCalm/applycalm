import assert from "node:assert/strict";
import { test } from "node:test";
import { runAll, type Task } from "../run-parallel.ts";

const bunEval = (name: string, code: string): Task => ({
  name,
  command: process.execPath,
  args: ["-e", code],
});

void test("runAll succeeds when every command exits zero and keeps task order", async () => {
  const results = await runAll([
    bunEval("first", 'console.log("one")'),
    bunEval("second", 'console.log("two")'),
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
  const results = await runAll([
    bunEval("ok", 'console.log("fine")'),
    bunEval("bad", 'console.error("broken"); process.exit(2)'),
  ]);
  assert.equal(results[0]?.code, 0);
  assert.equal(results[1]?.code, 2);
  assert.match(results[1]?.output ?? "", /broken/);
});
