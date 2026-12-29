// The messages the command line tool hands over while the app still starts (ARCHITECTURE §9).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { handoverKeeper, MOST_KEPT, TAKEN_MS } from "../../../src/main/command/handover.ts";
import type { Handover } from "../../../src/main/command/words.ts";

/** A keeper on a clock of the test's own, with the words of the messages the app took. */
function starting() {
  const clock = { now: 1_800_000_000_000 };
  const keeper = handoverKeeper(() => clock.now);
  const taken: string[] = [];
  const came = (text: string, at = clock.now) => {
    const message: Handover = { command: "send", application: "1", text, at, handed: randomUUID() };
    keeper.came(message);
  };
  keeper.serve(({ text }) => void taken.push(text));
  return { clock, keeper, taken, came };
}

void test("messages from before the app is open are taken then, in their order", () => {
  const { keeper, taken, came } = starting();
  came("first");
  came("second");
  // A start that fails never opens, so nothing of it is kept in the workspace.
  assert.deepEqual(taken, []);
  keeper.open();
  assert.deepEqual(taken, ["first", "second"]);
  came("third");
  assert.deepEqual(taken, ["first", "second", "third"]);
});

void test("only so many messages are kept, the first ones", () => {
  const { keeper, taken, came } = starting();
  const sent = Array.from({ length: MOST_KEPT + 5 }, (_, at) => String(at));
  for (const text of sent) came(text);
  keeper.open();
  assert.deepEqual(taken, sent.slice(0, MOST_KEPT));
});

void test("a start on another workspace takes no message from before it is open", () => {
  const { keeper, taken, came } = starting();
  came("before the restore");
  keeper.keepNone();
  came("after it");
  keeper.open();
  assert.deepEqual(taken, []);
  came("once open");
  assert.deepEqual(taken, ["once open"]);
});

void test("a message the tool no longer waits for is never taken", () => {
  const { clock, keeper, taken, came } = starting();
  const sent = clock.now;
  came("too early");
  clock.now += TAKEN_MS;
  came("in time");
  keeper.open();
  assert.deepEqual(taken, ["too early", "in time"]);
  clock.now += 1;
  came("handed over long ago", sent);
  assert.deepEqual(taken, ["too early", "in time"]);
});

void test("a message that waited too long behind another one says so when its turn comes", () => {
  const { clock, keeper, came } = starting();
  const inTime: (() => boolean)[] = [];
  keeper.serve((_message, still) => void inTime.push(still));
  keeper.open();
  came("behind another");
  assert.deepEqual(
    inTime.map((still) => still()),
    [true],
  );
  clock.now += TAKEN_MS + 1;
  assert.deepEqual(
    inTime.map((still) => still()),
    [false],
  );
});
