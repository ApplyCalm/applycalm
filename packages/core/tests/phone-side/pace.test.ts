// When the app calls a computer again that it lost.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Pace, type Stays } from "../../src/phone-side/pace.ts";
import { TestClock } from "./test-clock.ts";

const STAYS: Stays = { lookMs: 1, restAfterMs: 300_000, restMs: 300_001 };
const FAST = [1000, 2000, 4000, 8000, 15_000, 15_000];

interface Lost {
  readonly pace: Pace;
  readonly clock: TestClock;
}

/** The waits after `many` calls in a row that found nobody, each `apart` after the one before. */
function waits({ pace, clock }: Lost, many: number, apart = 15_000, isFull = false) {
  return Array.from({ length: many }, () => {
    clock.count += apart;
    if (isFull) pace.full();
    return pace.next();
  });
}

void test("a phone keeps its pace, however long the computer is gone and whatever the server says", () => {
  const clock = new TestClock();
  const pace = new Pace(clock);
  assert.deepEqual(waits({ pace, clock }, 6, 1_000_000), FAST);
  assert.deepEqual(waits({ pace, clock }, 2, 1_000_000, true), [15_000, 15_000]);
  pace.opened();
  pace.full();
  assert.equal(pace.next(), 1000);
});

void test("an app that stays connected rests once the computer was gone for five minutes", () => {
  const clock = new TestClock();
  const pace = new Pace(clock, STAYS);
  assert.deepEqual(waits({ pace, clock }, 6), FAST);
  clock.count += STAYS.restAfterMs;
  assert.equal(pace.next(), STAYS.restMs);
  pace.fresh();
  assert.equal(pace.next(), 1000, "The person is back");
  clock.count += STAYS.restAfterMs;
  assert.equal(pace.next(), STAYS.restMs);
  pace.opened();
  assert.equal(pace.next(), 1000, "It was connected again");
});

void test("connections that a full server ends at once count as none", () => {
  const clock = new TestClock();
  const pace = new Pace(clock, STAYS);
  const ended = () => {
    pace.opened();
    clock.count += 20_000;
    pace.full();
    return pace.next();
  };
  assert.equal(ended(), 15_000);
  const all = Array.from({ length: 16 }, ended);
  assert.equal(all.at(-1), STAYS.restMs);
  // One that held for long was a good one.
  pace.opened();
  clock.count += STAYS.restAfterMs;
  pace.full();
  assert.equal(pace.next(), 15_000);
});

void test("what a full server said of one call says nothing of the next one", () => {
  const clock = new TestClock();
  const pace = new Pace(clock, STAYS);
  pace.full();
  // The same call then found the computer at its own address.
  pace.opened();
  assert.equal(pace.next(), 1000);
  pace.full();
  pace.fresh();
  assert.equal(pace.next(), 1000);
});
