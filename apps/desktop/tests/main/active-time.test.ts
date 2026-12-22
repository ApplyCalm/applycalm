// How long the person is active in an application (ROADMAP, Phase 1 exit test): the time between
// two inputs in the same application, and never a pause of more than a minute.
import assert from "node:assert/strict";
import { test } from "node:test";
import { activeTime } from "../../src/main/active-time.ts";

const SECOND = 1000;

/** A count on a clock the test moves, and each time it kept. */
function counting() {
  const kept: [number, number][] = [];
  const clock = { now: 0 };
  const time = activeTime({
    now: () => clock.now,
    keep: async (application, ms) => {
      kept.push([application, ms]);
    },
  });
  const inputAt = (seconds: number, application?: number) => {
    clock.now = seconds * SECOND;
    return time.input(application);
  };
  return { kept, time, inputAt };
}

void test("the time between two inputs counts, and a pause of more than a minute does not", async () => {
  const { kept, time, inputAt } = counting();
  await inputAt(0, 7);
  await inputAt(10, 7);
  await inputAt(71, 7);
  await inputAt(76, 7);
  await time.leaves();
  assert.deepEqual(kept, [[7, 15 * SECOND]]);
});

void test("half a minute of activity is kept at once, so a crash loses little", async () => {
  const { kept, time, inputAt } = counting();
  await inputAt(0, 7);
  await inputAt(20, 7);
  assert.deepEqual(kept, []);
  await inputAt(35, 7);
  await inputAt(40, 7);
  assert.deepEqual(kept, [[7, 35 * SECOND]]);
  await time.leaves();
  assert.deepEqual(kept.slice(1), [[7, 5 * SECOND]]);
});

void test("each application counts its own time, and another page counts for none", async () => {
  const { kept, time, inputAt } = counting();
  await inputAt(0, 7);
  await inputAt(4, 7);
  await inputAt(9, 8);
  await inputAt(12, 8);
  await inputAt(15);
  await inputAt(20);
  await inputAt(21, 7);
  await time.leaves();
  assert.deepEqual(kept, [
    [7, 4 * SECOND],
    [8, 3 * SECOND],
  ]);
});

void test("time away from the app does not count, however short", async () => {
  const { kept, time, inputAt } = counting();
  await inputAt(0, 7);
  await inputAt(5, 7);
  await time.leaves();
  await inputAt(20, 7);
  await inputAt(22, 7);
  await time.leaves();
  assert.deepEqual(kept, [
    [7, 5 * SECOND],
    [7, 2 * SECOND],
  ]);
});
