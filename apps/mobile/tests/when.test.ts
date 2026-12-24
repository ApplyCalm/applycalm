import assert from "node:assert/strict";
import { test } from "node:test";
import { whenShort } from "../src/when.ts";

const now = new Date(2026, 11, 24, 18, 0);

void test("a time of today is the clock's, and an earlier one is its date", () => {
  assert.match(whenShort(new Date(2026, 11, 24, 9, 5), now, "en"), /^9:05\sAM$/);
  assert.equal(whenShort(new Date(2026, 11, 23, 23, 59), now, "en"), "Dec 23");
});

void test("Arabic takes its own words with the digits 0 to 9", () => {
  assert.match(whenShort(new Date(2026, 11, 24, 9, 5), now, "ar"), /^9:05\sص$/);
  assert.equal(whenShort(new Date(2026, 11, 23), now, "ar"), "23 ديسمبر");
});
