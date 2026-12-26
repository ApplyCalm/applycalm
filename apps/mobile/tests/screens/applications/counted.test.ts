// The number of applications of a choice, as a person reads it and as a screen reader says it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { counted, countOf } from "../../../src/screens/applications/counted.ts";
import { wordsIn } from "../../../src/words.ts";

void test("a choice has its number after it, and none while it has no application", () => {
  assert.equal(counted("Interview", 2, "en"), "Interview 2");
  assert.equal(counted("المُرسلة", 12, "ar"), "المُرسلة 12");
  assert.equal(counted("Interview", 0, "en"), "Interview");
});

void test("a screen reader hears what the number counts", () => {
  const { t } = wordsIn("en");
  assert.deepEqual(countOf(t, 2, "en"), { short: "2", spoken: "2 applications" });
  assert.deepEqual(countOf(t, 1, "en"), { short: "1", spoken: "1 application" });
  assert.deepEqual(countOf(t, 0, "en"), { short: "0", spoken: "0 applications" });
});

void test("in Arabic the count takes its own form", () => {
  const { t } = wordsIn("ar");
  assert.deepEqual(
    [0, 1, 2, 3, 11, 100].map((count) => countOf(t, count, "ar").spoken),
    ["بلا طلبات", "طلب واحد", "طلبان", "3 طلبات", "11 طلبًا", "100 طلب"],
  );
});
