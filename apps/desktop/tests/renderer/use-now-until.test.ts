// When a page reads the time again for a moment it waits for. Made-up times only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dayAfter, readUntil } from "../../src/renderer/use-now-until.ts";

const SECOND = 1000;
const MINUTE = 60 * SECOND;

void test("a page that stood idle reads the time as the moment comes, and not after it", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 0 });
  const read: number[] = [];
  // It stood two minutes with nothing to wait for before it was told of this one.
  t.mock.timers.tick(2 * MINUTE);
  readUntil(Date.now() + 10 * SECOND, (now) => read.push(now.getTime()));
  t.mock.timers.tick(10 * SECOND);
  assert.deepEqual(read, [2 * MINUTE + 10 * SECOND]);
  t.mock.timers.tick(5 * MINUTE);
  assert.equal(read.length, 1);
});

void test("a moment that came while nothing waited for it is told at once", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: MINUTE });
  const read: number[] = [];
  readUntil(MINUTE - 1, (now) => read.push(now.getTime()));
  t.mock.timers.tick(1);
  assert.equal(read.length, 1);
});

void test("the time is read each minute until the moment, or until the page stops", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 0 });
  const read: number[] = [];
  const stop = readUntil(5 * MINUTE, (now) => read.push(now.getTime()));
  for (let minute = 0; minute < 2; minute += 1) t.mock.timers.tick(MINUTE);
  assert.deepEqual(read, [MINUTE, 2 * MINUTE]);
  stop();
  t.mock.timers.tick(5 * MINUTE);
  assert.equal(read.length, 2);
});

void test("the day after a moment begins at midnight, also over a month and a year", () => {
  assert.deepEqual(dayAfter(new Date(2026, 5, 3, 23, 59)), new Date(2026, 5, 4));
  assert.deepEqual(dayAfter(new Date(2026, 5, 4)), new Date(2026, 5, 5));
  assert.deepEqual(dayAfter(new Date(2026, 11, 31, 8)), new Date(2027, 0, 1));
});
