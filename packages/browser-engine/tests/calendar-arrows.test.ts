import assert from "node:assert/strict";
import { test } from "node:test";
import { monthsTo, turnTo } from "../src/calendar-arrows.ts";
import type { YearAndMonth } from "../src/calendar-title.ts";
import type { Way } from "../src/calendar-words.ts";

const day = (year: number, month: number) => ({ year, month, day: 9 });

/** A calendar whose arrows go `by` so many months for `each` so many presses, and its presses. */
function turning(by: number, each = 1) {
  const pressed: Way[] = [];
  const turn = async ({ year, month }: YearAndMonth, way: Way, mayPress: () => boolean) => {
    for (let press = 0; press < each; press += 1) {
      if (!mayPress()) return undefined;
      pressed.push(way);
    }
    const at = year * 12 + month - 1 + (way === "next" ? by : -by);
    return { year: Math.floor(at / 12), month: (at % 12) + 1 };
  };
  return { pressed, turn };
}

void test("a calendar is turned month by month to the one asked for, over a year's end", async () => {
  const { pressed, turn } = turning(1);
  const from = { year: 2026, month: 11 };
  assert.deepEqual(await turnTo(day(2027, 2), from, turn), { year: 2027, month: 2 });
  assert.deepEqual(pressed, ["next", "next", "next"]);
  assert.deepEqual(await turnTo(day(2026, 9), from, turn), { year: 2026, month: 9 });
  assert.deepEqual(pressed.slice(3), ["previous", "previous"]);
});

void test("a calendar that shows the month already is not turned", async () => {
  const { pressed, turn } = turning(1);
  const shown = { year: 2027, month: 2 };
  assert.equal(await turnTo(day(2027, 2), shown, turn), shown);
  assert.deepEqual(pressed, []);
});

void test("a calendar that stands, goes away from the month or past it is left at once", async () => {
  const from = { year: 2026, month: 11 };
  for (const by of [0, -1, 6, 12]) {
    const { pressed, turn } = turning(by);
    assert.equal(await turnTo(day(2027, 2), from, turn), undefined, String(by));
    assert.equal(pressed.length, 1, String(by));
  }
  // One that no longer says what month it shows.
  let asked = 0;
  const lost = async () => {
    asked += 1;
    return undefined;
  };
  assert.equal(await turnTo(day(2027, 2), from, lost), undefined);
  assert.equal(asked, 1);
});

void test("a month that ten years of presses can't reach gets none", async () => {
  const { pressed, turn } = turning(1);
  const from = { year: 2026, month: 11 };
  // A Hijri, a Persian and a Thai calendar, asked for a day of 2027.
  for (const year of [1448, 1405, 2569])
    assert.equal(await turnTo(day(2027, 2), { year, month: 7 }, turn), undefined, String(year));
  assert.equal(await turnTo(day(2016, 10), from, turn), undefined);
  assert.deepEqual(pressed, []);
  assert.deepEqual(await turnTo(day(2016, 11), from, turn), { year: 2016, month: 11 });
  assert.equal(pressed.length, 120);
});

void test("each press counts, also where a turn needs two", async () => {
  const { pressed, turn } = turning(1, 2);
  assert.equal(await turnTo(day(2032, 11), { year: 2026, month: 11 }, turn), undefined);
  assert.equal(pressed.length, 120);
});

void test("a thirteenth month stands before the next year's first", () => {
  assert.ok(monthsTo(day(2019, 1), { year: 2018, month: 13 }) > 0);
  assert.ok(monthsTo(day(2018, 13), { year: 2018, month: 12 }) > 0);
  assert.equal(monthsTo(day(2018, 13), { year: 2018, month: 13 }), 0);
});
