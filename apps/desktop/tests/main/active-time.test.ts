// How long the person is active in an application (ROADMAP, Phase 1 exit test): the time between
// two inputs in the same application, and never a pause of more than a minute.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { activeTime, applicationAt } from "../../src/main/active-time.ts";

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

void test("what is counted so far is kept when asked for, and the count goes on", async () => {
  const { kept, time, inputAt } = counting();
  await inputAt(0, 7);
  await inputAt(5, 7);
  await time.kept();
  assert.deepEqual(kept, [[7, 5 * SECOND]]);
  await time.kept();
  await inputAt(8, 7);
  await time.leaves();
  assert.deepEqual(kept.slice(1), [[7, 3 * SECOND]]);
});

void test("what is asked for waits for the time still being written", async () => {
  const writing = Promise.withResolvers<void>();
  const time = activeTime({ now: () => clock.now, keep: () => writing.promise });
  const clock = { now: 0 };
  await time.input(7);
  clock.now = 5 * SECOND;
  await time.input(7);
  const leaving = time.leaves();
  const order: string[] = [];
  const kept = time.kept().then(() => order.push("kept"));
  const wrote = writing.promise.then(() => order.push("wrote"));
  await setImmediate();
  assert.deepEqual(order, []);
  writing.resolve();
  await Promise.all([kept, wrote, leaving]);
  assert.deepEqual(order, ["wrote", "kept"]);
});

void test("only the Workspace of an application is one's, and a page with no address is none's", () => {
  assert.equal(applicationAt("applycalm://app/index.html#workspace/7"), 7);
  assert.equal(applicationAt("applycalm://app/index.html#applications/7"), undefined);
  assert.equal(applicationAt("applycalm://app/index.html#workspace/7x"), undefined);
  // The page Your turn opened to look at the address of one application is that one's.
  assert.equal(applicationAt("applycalm://app/index.html#applications/turn/addresses/7"), 7);
  assert.equal(
    applicationAt("applycalm://app/index.html#applications/turn/questions/7"),
    undefined,
  );
  assert.equal(applicationAt(""), undefined);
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
