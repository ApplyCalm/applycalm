import assert from "node:assert/strict";
import { test } from "node:test";
import { untilTomorrow, whenShort } from "../src/when.ts";

const now = new Date(2026, 11, 24, 18, 0);

void test("a time of today is the clock's, and an earlier one is its date", () => {
  assert.match(whenShort(new Date(2026, 11, 24, 9, 5), now, "en"), /^9:05\sAM$/);
  assert.equal(whenShort(new Date(2026, 11, 23, 23, 59), now, "en"), "Dec 23");
});

void test("Arabic takes its own words with the digits 0 to 9", () => {
  assert.match(whenShort(new Date(2026, 11, 24, 9, 5), now, "ar"), /^9:05\sص$/);
  assert.equal(whenShort(new Date(2026, 11, 23), now, "ar"), "23 ديسمبر");
});

void test("the day ends at the next midnight, whatever its length", () => {
  assert.equal(untilTomorrow(now), 6 * 3_600_000);
  const before = process.env["TZ"];
  try {
    process.env["TZ"] = "America/New_York";
    assert.equal(untilTomorrow(new Date(2026, 2, 8)), 23 * 3_600_000);
    assert.equal(untilTomorrow(new Date(2026, 10, 1)), 25 * 3_600_000);
  } finally {
    if (before === undefined) delete process.env["TZ"];
    else process.env["TZ"] = before;
  }
  const last = new Date(2026, 11, 31, 23, 59, 59, 999);
  assert.equal(untilTomorrow(last), 1);
  const next = new Date(last.getTime() + untilTomorrow(last));
  assert.equal(whenShort(last, next, "en"), "Dec 31");
});
