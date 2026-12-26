// Under which heading a row of Applications stands, by the day it last changed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { groupsOf } from "../../../src/screens/applications/groups.ts";

/** A Friday. */
const NOW = new Date(2026, 11, 25, 9, 41).getTime();
const at = (month: number, day: number, hour = 12, year = 2026) => ({
  changedAt: new Date(year, month - 1, day, hour).toISOString(),
});
const MONDAY = 1;
const SATURDAY = 6;
const names = (rows: readonly { changedAt: string }[], first = MONDAY) =>
  groupsOf(rows, NOW, first).map(({ of, rows: some }) =>
    of.kind === "month" ? `${of.year}-${of.month} ${some.length}` : `${of.kind} ${some.length}`,
  );

void test("today, the rest of this week and then each month have a group of their own", () => {
  const rows = [
    at(12, 25, 0),
    at(12, 24, 23),
    at(12, 21, 0),
    at(12, 20, 23),
    at(12, 1),
    at(11, 30),
    at(12, 31, 12, 2025),
  ];
  assert.deepEqual(names(rows), ["today 1", "week 2", "2026-12 2", "2026-11 1", "2025-12 1"]);
});

void test("the week begins on the phone's own first day", () => {
  assert.deepEqual(names([at(12, 20), at(12, 19)]), ["2026-12 2"]);
  assert.deepEqual(names([at(12, 20), at(12, 19), at(12, 18)], SATURDAY), ["week 2", "2026-12 1"]);
});

void test("a time that has not come yet is today's, and a group without a row is not there", () => {
  assert.deepEqual(names([at(12, 27)]), ["today 1"]);
  assert.deepEqual(names([]), []);
});

void test("a month says its year only where that is another one", () => {
  const [group] = groupsOf([at(12, 31, 12, 2025)], NOW, MONDAY);
  assert.deepEqual(group?.of, { kind: "month", year: 2025, month: 12, sameYear: false });
});
