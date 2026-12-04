import assert from "node:assert/strict";
import { test } from "node:test";
import { selectE2eFiles } from "../../scripts/e2e.ts";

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
