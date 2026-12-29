// Whether an application goes on with its due turn, from the request until that turn is over.
import assert from "node:assert/strict";
import { test } from "node:test";
import { goingTurns } from "../../src/main/job-going.ts";

void test("an application goes on from the request until its last turn is over, and the page hears of both", async () => {
  const seen: [number, boolean][] = [];
  const turns = goingTurns((application) => seen.push([application, turns.goingOn(application)]));
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  const one = turns.through(4, () => first.promise);
  const two = turns.through(4, () => second.promise);
  assert.deepEqual([turns.goingOn(4), turns.goingOn(5)], [true, false]);
  first.resolve();
  await one;
  assert.equal(turns.goingOn(4), true);
  second.resolve();
  await two;
  assert.equal(turns.goingOn(4), false);
  assert.deepEqual(seen, [
    [4, true],
    [4, true],
    [4, true],
    [4, false],
  ]);
});

void test("a turn that fails is over too, and its failure rises", async () => {
  const turns = goingTurns(() => undefined);
  await assert.rejects(
    turns.through(4, () => Promise.reject(new Error("No turn"))),
    /No turn/,
  );
  assert.equal(turns.goingOn(4), false);
});

void test("what is left to do waits for an application's last request, and follows a failed one", async () => {
  const turns = goingTurns(() => undefined);
  const left: string[] = [];
  const leave = (name: string) => () => {
    left.push(name);
  };
  const first = Promise.withResolvers<void>();
  const one = turns.through(4, () => first.promise, leave("first"));
  await turns.through(4, () => Promise.resolve(), leave("second"));
  assert.deepEqual(left, []);
  first.reject(new Error("No turn"));
  await assert.rejects(one, /No turn/);
  assert.deepEqual(left, ["first"]);
});

void test("two requests that end together leave what is left to do to one of them", async () => {
  for (const fails of [false, true]) {
    const turns = goingTurns(() => undefined);
    const going: boolean[] = [];
    const leave = () => void going.push(turns.goingOn(4));
    const both = Promise.withResolvers<void>();
    const asked = [1, 2].map(() => turns.through(4, () => both.promise, leave));
    if (fails) both.reject(new Error("No turn"));
    else both.resolve();
    const ended = await Promise.allSettled(asked);
    const state = fails ? "rejected" : "fulfilled";
    assert.deepEqual(
      ended.map(({ status }) => status),
      [state, state],
    );
    // The application still goes on while it is done.
    assert.deepEqual([going, turns.goingOn(4)], [[true], false]);
  }
});

void test("a request that comes while the last one does what is left has it done again after its own", async () => {
  const turns = goingTurns(() => undefined);
  const left: string[] = [];
  const doing = Promise.withResolvers<void>();
  const begun = Promise.withResolvers<void>();
  const one = turns.through(
    4,
    () => Promise.resolve(),
    () => {
      left.push("first");
      begun.resolve();
      return doing.promise;
    },
  );
  await begun.promise;
  await turns.through(
    4,
    () => Promise.resolve(),
    () => void left.push("second"),
  );
  assert.deepEqual([left, turns.goingOn(4)], [["first", "second"], true]);
  doing.resolve();
  await one;
  assert.equal(turns.goingOn(4), false);
});
