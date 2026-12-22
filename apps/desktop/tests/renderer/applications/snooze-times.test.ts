import assert from "node:assert/strict";
import { test } from "node:test";
import { morningAfter } from "../../../src/renderer/applications/snooze-times.ts";

void test("a snooze ends at nine in the morning, on the person's own clock", () => {
  const late = new Date(2026, 11, 31, 23, 59);
  assert.deepEqual(morningAfter(late, 1), new Date(2027, 0, 1, 9));
  assert.deepEqual(morningAfter(late, 7), new Date(2027, 0, 7, 9));
  // A clock that moves for summer still reads nine.
  for (const days of [90, 180, 270]) assert.equal(morningAfter(late, days).getHours(), 9);
});
