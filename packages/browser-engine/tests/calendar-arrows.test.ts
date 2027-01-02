import assert from "node:assert/strict";
import { test } from "node:test";
import { monthsTo, turnTo } from "../src/calendar-arrows.ts";
import type { Way, YearAndMonth } from "../src/calendar-title.ts";

const day = (year: number, month: number) => ({ year, month, day: 9 });

/** A calendar whose arrows go `by` so many months, and the ways it was turned. */
function turning(by: number) {
  const turned: Way[] = [];
  const turn = async ({ year, month }: YearAndMonth, way: Way) => {
    turned.push(way);
    const at = year * 12 + month - 1 + (way === "next" ? by : -by);
    return { year: Math.floor(at / 12), month: (at % 12) + 1 };
  };
  return { turned, turn };
}

void test("a calendar is turned month by month to the one asked for, over a year's end", async () => {
  const { turned, turn } = turning(1);
  const from = { year: 2026, month: 11 };
  assert.deepEqual(await turnTo(day(2027, 2), from, turn), { year: 2027, month: 2 });
  assert.deepEqual(turned, ["next", "next", "next"]);
  assert.deepEqual(await turnTo(day(2026, 9), from, turn), { year: 2026, month: 9 });
  assert.deepEqual(turned.slice(3), ["previous", "previous"]);
});

void test("a calendar that shows the month already is not turned", async () => {
  const { turned, turn } = turning(1);
  const shown = { year: 2027, month: 2 };
  assert.equal(await turnTo(day(2027, 2), shown, turn), shown);
  assert.deepEqual(turned, []);
});

void test("a calendar that stands, goes away from the month or past it is left at once", async () => {
  const from = { year: 2026, month: 11 };
  for (const [by, asked] of [
    [0, day(2027, 2)],
    [-1, day(2027, 2)],
    [6, day(2027, 2)],
    [12, day(2027, 2)],
  ] as const) {
    const { turned, turn } = turning(by);
    assert.equal(await turnTo(asked, from, turn), undefined, String(by));
    assert.equal(turned.length, 1, String(by));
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

void test("the presses on an arrow are bounded, at ten years of months", async () => {
  const { turned, turn } = turning(1);
  const from = { year: 2026, month: 11 };
  assert.deepEqual(await turnTo(day(2016, 11), from, turn), { year: 2016, month: 11 });
  assert.equal(turned.length, 120);
  assert.equal(await turnTo(day(1990, 1), from, turn), undefined);
  assert.equal(turned.length, 240);
});

void test("a thirteenth month stands before the next year's first", () => {
  assert.ok(monthsTo(day(2019, 1), { year: 2018, month: 13 }) > 0);
  assert.ok(monthsTo(day(2018, 13), { year: 2018, month: 12 }) > 0);
  assert.equal(monthsTo(day(2018, 13), { year: 2018, month: 13 }), 0);
});
