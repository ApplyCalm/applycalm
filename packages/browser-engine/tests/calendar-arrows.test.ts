import assert from "node:assert/strict";
import { test } from "node:test";
import { isNext, monthsTo, type Month, turnTo } from "../src/calendar-arrows.ts";
import type { Way } from "../src/calendar-words.ts";

const day = (year: number, month: number) => ({ year, month, day: 9 });
const at = (year: number, month: number): Month => ({ year, month, days: 30, column: 0 });

const lost = async () => undefined;

/** A calendar whose arrows go `by` so many months for `each` so many presses, and its presses. */
function turning(by: number, each = 1) {
  const pressed: Way[] = [];
  const turn = async ({ year, month }: Month, way: Way, mayPress: () => boolean) => {
    for (let press = 0; press < each; press += 1) {
      if (!mayPress()) return undefined;
      pressed.push(way);
    }
    const all = year * 12 + month - 1 + (way === "next" ? by : -by);
    return at(Math.floor(all / 12), (all % 12) + 1);
  };
  return { pressed, turn };
}

void test("a calendar is turned month by month to the one asked for, over a year's end", async () => {
  const { pressed, turn } = turning(1);
  const from = at(2026, 11);
  assert.deepEqual(await turnTo(day(2027, 2), from, turn), { there: at(2027, 2) });
  assert.deepEqual(pressed, ["next", "next", "next"]);
  assert.deepEqual(await turnTo(day(2026, 9), from, turn), { there: at(2026, 9) });
  assert.deepEqual(pressed.slice(3), ["previous", "previous"]);
});

void test("a calendar that shows the month already is not turned", async () => {
  const { pressed, turn } = turning(1);
  const shown = at(2027, 2);
  assert.deepEqual(await turnTo(day(2027, 2), shown, turn), { there: shown });
  assert.deepEqual(pressed, []);
});

void test("a calendar that stands, goes away from the month or past it is left at once", async () => {
  for (const by of [0, -1, 6, 12]) {
    const { pressed, turn } = turning(by);
    assert.deepEqual(await turnTo(day(2027, 2), at(2026, 11), turn), {}, String(by));
    assert.equal(pressed.length, 1, String(by));
  }
  // One that no longer says what month it shows.
  assert.deepEqual(await turnTo(day(2027, 2), at(2026, 11), lost), {});
});

void test("a month that ten years of presses can't reach gets none", async () => {
  const { pressed, turn } = turning(1);
  // A Hijri, a Persian and a Thai calendar, asked for a day of 2027.
  for (const year of [1448, 1405, 2569])
    assert.deepEqual(await turnTo(day(2027, 2), at(year, 7), turn), {}, String(year));
  assert.deepEqual(await turnTo(day(2016, 10), at(2026, 11), turn), {});
  assert.deepEqual(pressed, []);
  assert.deepEqual(await turnTo(day(2016, 11), at(2026, 11), turn), { there: at(2016, 11) });
  assert.equal(pressed.length, 120);
});

void test("a turn that the presses don't last for says how far the calendar came", async () => {
  const { pressed, turn } = turning(1, 2);
  assert.deepEqual(await turnTo(day(2032, 11), at(2026, 11), turn), { reached: at(2031, 11) });
  assert.equal(pressed.length, 120);
});

void test("a thirteenth month stands before the next year's first", () => {
  assert.ok(monthsTo(day(2019, 1), { year: 2018, month: 13 }) > 0);
  assert.ok(monthsTo(day(2018, 13), { year: 2018, month: 12 }) > 0);
  assert.equal(monthsTo(day(2018, 13), { year: 2018, month: 13 }), 0);
});

const month = (year: number, one: number, days: number, column: number | null): Month => ({
  year,
  month: one,
  days,
  column,
});

void test("the days of the next month go on in the week where those of the one before end", () => {
  // December 2026 starts on a Tuesday and January 2027 on a Friday, in weeks from Sunday.
  const december = month(2026, 12, 31, 2);
  const january = month(2027, 1, 31, 5);
  assert.equal(isNext(december, january, "next"), true);
  assert.equal(isNext(january, december, "previous"), true);
  assert.equal(isNext(december, january, "previous"), false);
  // The title turned, and the days of December still stand there.
  assert.equal(isNext(december, month(2027, 1, 31, 2), "next"), false);
  // February 2027 has 28 days, after which March starts in the same column.
  const february = month(2027, 2, 28, 1);
  assert.equal(isNext(february, month(2027, 3, 31, 1), "next"), true);
  assert.equal(isNext(february, month(2027, 3, 28, 1), "next"), false);
  // A month further on, and days whose column can't be read.
  assert.equal(isNext(december, month(2027, 2, 28, 1), "next"), false);
  assert.equal(isNext(december, { ...january, column: null }, "next"), false);
  // Two months of the Hijri calendar, and a thirteenth month.
  assert.equal(isNext(month(1448, 7, 30, 3), month(1448, 8, 29, 5), "next"), true);
  assert.equal(isNext(month(1448, 7, 30, 3), month(1448, 8, 30, 3), "next"), false);
  assert.equal(isNext(month(2018, 13, 30, 0), month(2019, 1, 30, 2), "next"), true);
});
