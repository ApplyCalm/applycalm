// How long ago something was, in the few letters of a row and in the words a screen reader says.
import assert from "node:assert/strict";
import { test } from "node:test";
import { agoOf, agoShort, changedWords, waitingWords } from "../src/ago.ts";
import type { Language } from "../src/languages.ts";
import { wordsIn } from "../src/words.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** A Friday, in the time zone of the machine that runs the test. */
const NOW = new Date(2026, 11, 25, 9, 41).getTime();

const said = (at: number, language: Language = "en") => {
  const { t } = wordsIn(language);
  const ago = agoOf(at, NOW);
  return [
    agoShort(t, ago, language),
    waitingWords(t, ago, language),
    changedWords(t, ago, language),
  ];
};

void test("less than a minute is now, and so is a time that has not come yet", () => {
  const now = ["Now", "Waiting for less than a minute", "Changed just now"];
  assert.deepEqual(said(NOW), now);
  assert.deepEqual(said(NOW - MINUTE + 1), now);
  assert.deepEqual(said(NOW + 3 * HOUR), now);
});

void test("the first day is counted in minutes and hours, never rounded up", () => {
  assert.deepEqual(said(NOW - 4 * MINUTE - 59_000), [
    "4 min",
    "Waiting for 4 minutes",
    "Changed 4 minutes ago",
  ]);
  assert.deepEqual(said(NOW - HOUR), ["1 h", "Waiting for 1 hour", "Changed 1 hour ago"]);
  assert.equal(said(NOW - DAY + 1)[0], "23 h");
  assert.deepEqual(said(NOW - 2 * HOUR, "ar"), ["2 س", "ينتظر منذ ساعتين", "تغيّر منذ ساعتين"]);
});

void test("from a day on it is the weekday, and from a week on the date", () => {
  assert.deepEqual(said(NOW - DAY), ["Thu", "Waiting for 1 day", "Changed 1 day ago"]);
  assert.deepEqual(said(NOW - 3 * DAY), ["Tue", "Waiting for 3 days", "Changed 3 days ago"]);
  assert.deepEqual(said(NOW - 3 * DAY, "ar"), ["الثلاثاء", "ينتظر منذ 3 أيام", "تغيّر منذ 3 أيام"]);
  assert.deepEqual(said(NOW - 7 * DAY), [
    "Dec 18",
    "Waiting since December 18",
    "Changed on December 18",
  ]);
  assert.deepEqual(said(NOW - 7 * DAY, "ar"), [
    "18 ديسمبر",
    "ينتظر منذ 18 ديسمبر",
    "تغيّر في 18 ديسمبر",
  ]);
  assert.equal(said(NOW - 360 * DAY)[0], "Dec 30, 2025");
});

void test("a weekday is never the one of today, also late on its evening", () => {
  // Six days and 23 hours before, which is a week by the calendar.
  const at = new Date(2026, 11, 18, 10, 41).getTime();
  assert.equal(said(at)[0], "Dec 18");
  assert.equal(said(new Date(2026, 11, 19, 0, 5).getTime())[0], "Sat");
});

void test("the days are the calendar's where a night has 23 or 25 hours", () => {
  // Counted by the date alone, whichever hours the zone of the machine skips.
  for (const month of [2, 3, 9, 10])
    for (let day = 1; day < 28; day += 1) {
      const now = new Date(2026, month, day, 0, 30).getTime();
      const at = new Date(2026, month, day - 3, 0, 10).getTime();
      assert.deepEqual(agoOf(at, now), { kind: "days", count: 3, at });
    }
});

void test("the days are the calendar's on either side of a clock change", () => {
  const before = process.env["TZ"];
  process.env["TZ"] = "America/New_York";
  try {
    const spring = Date.parse("2026-03-07T12:00:00-05:00");
    assert.deepEqual(agoOf(spring, Date.parse("2026-03-09T12:00:00-04:00")), {
      kind: "days",
      count: 2,
      at: spring,
    });
    const at = Date.parse("2026-11-01T00:10:00-04:00");
    const now = Date.parse("2026-11-01T23:50:00-05:00");
    assert.deepEqual(agoOf(at, now), { kind: "hours", count: 24 });
    const next = Date.parse("2026-11-02T00:20:00-05:00");
    assert.deepEqual(agoOf(at, next), { kind: "days", count: 1, at });
  } finally {
    if (before === undefined) delete process.env["TZ"];
    else process.env["TZ"] = before;
  }
});
