// What counts for the goal of a week, by the week of the person's language.
import assert from "node:assert/strict";
import { test } from "node:test";
import { sentSince, weekStart } from "../../../src/renderer/goal/week.ts";

/** A Wednesday, in the clock of the person. */
const NOW = new Date(2026, 11, 30, 10, 0);
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour);

void test("a week begins at midnight of the first day the language's calendar has", () => {
  // Sunday in English, Saturday in Arabic.
  assert.deepEqual(weekStart(NOW, "en"), at(27, 0));
  assert.deepEqual(weekStart(NOW, "ar"), at(26, 0));
  assert.deepEqual(weekStart(NOW, "ar-u-nu-arab"), at(26, 0));
});

void test("the first day itself begins the week, and the day before it ends one", () => {
  assert.deepEqual(weekStart(at(27, 0), "en"), at(27, 0));
  assert.deepEqual(weekStart(at(26, 23), "en"), at(20, 0));
});

void test("only what was sent since then counts", () => {
  const sent = [at(26, 23), at(27, 0), at(30, 9)].map((day) => day.toISOString());
  assert.equal(sentSince(sent, weekStart(NOW, "en")), 2);
  assert.equal(sentSince(sent, weekStart(NOW, "ar")), 3);
  assert.equal(sentSince([], weekStart(NOW, "en")), 0);
});
