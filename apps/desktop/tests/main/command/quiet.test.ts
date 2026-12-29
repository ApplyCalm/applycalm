import assert from "node:assert/strict";
import { test } from "node:test";
import { seen } from "../../../src/main/command/quiet.ts";

void test("a slow read counts for no time the application stayed the same", () => {
  const first = seen({ as: "idle", from: 0, to: 3500 });
  assert.equal(first.ms, 0);
  const second = seen({ as: "idle", from: 4500, to: 8500 }, first);
  assert.equal(second.ms, 1000);
  // What the second read took counts by now, as the application was the same after it.
  assert.equal(seen({ as: "idle", from: 9500, to: 9510 }, second).ms, 6000);
});

void test("the time starts again once the application changed", () => {
  const before = { as: "idle", ms: 9000, at: 1000 };
  assert.deepEqual(seen({ as: "working", from: 2000, to: 2400 }, before), {
    as: "working",
    ms: 0,
    at: 2400,
  });
});

void test("a look long after the last one came after a sleep and counts as one pause", () => {
  const before = { as: "idle", ms: 2000, at: 1000 };
  assert.equal(seen({ as: "idle", from: 3_601_000, to: 3_601_010 }, before).ms, 3000);
});
