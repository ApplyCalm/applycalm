// Fails on purpose. run.ts runs it under each runner to see that a failing
// test gives a failing exit, so a runner cannot pass the spike by reporting nothing.
import assert from "node:assert/strict";
import { test } from "node:test";

void test("passes", () => {
  assert.equal(1, 1);
});

void test("fails on purpose", () => {
  assert.equal(1, 2);
});
