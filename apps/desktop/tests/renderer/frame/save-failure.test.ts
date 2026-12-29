// What a change of an application that could not be saved leaves for the notice, and its Try again.
import assert from "node:assert/strict";
import { test } from "node:test";
import { asksAgain, type JobFailure, savesTo } from "../../../src/renderer/frame/save-failure.ts";

// Two applications of one role, as at two employers.
const FIRST = { id: "1", role: "Garden Planner" };
const SECOND = { id: "2", role: "Garden Planner" };

/** The failures as the frame holds them, and how often it said that one was saved after all. */
function frame() {
  const now: { failures: readonly JobFailure[]; saved: number } = { failures: [], saved: 0 };
  const save = savesTo((change) => (now.failures = change(now.failures)), {
    focused: () => null,
    saved: () => (now.saved += 1),
  });
  /** The changes that failed, the last to show at the end. */
  const left = () => now.failures.map(({ about, what, tries }) => [about.id, what, tries]);
  return { now, save, left };
}

/** A change whose first `times` tries fail. */
function failing(times: number) {
  const tries = { count: 0 };
  const change = async () => {
    tries.count += 1;
    if (tries.count <= times) throw new Error("The disk is full");
  };
  return { tries, change };
}

void test("trying again makes the same change until it is saved, and says so once", async () => {
  const { now, save, left } = frame();
  const { tries, change } = failing(2);
  await save(FIRST, "pinned", change);
  assert.deepEqual(left(), [["1", "pinned", 0]]);
  await now.failures[0]?.again();
  assert.deepEqual(left(), [["1", "pinned", 1]]);
  assert.equal(now.saved, 0);
  await now.failures[0]?.again();
  assert.deepEqual(left(), []);
  assert.deepEqual([tries.count, now.saved], [3, 1]);
});

void test("only the same change of the same application takes its notice away", async () => {
  const { save, left } = frame();
  await save(FIRST, "pinned", failing(1).change);
  await save(SECOND, "pinned", failing(0).change);
  await save(FIRST, "snoozed", failing(0).change);
  assert.deepEqual(left(), [["1", "pinned", 0]]);
  await save(FIRST, "unpinned", failing(0).change);
  assert.deepEqual(left(), [], "the pin is as the person last wanted it");
});

void test("a second failure shows first and leaves the other one, each with its own Try again", async () => {
  const { now, save, left } = frame();
  await save(FIRST, "pinned", failing(1).change);
  const gate = Promise.withResolvers<void>();
  const slow = { fails: true };
  await save(SECOND, "settled", async () => {
    if (slow.fails) throw new Error("The disk is full");
    await gate.promise;
  });
  assert.deepEqual(left(), [
    ["1", "pinned", 0],
    ["2", "settled", 0],
  ]);
  slow.fails = false;
  const trying = now.failures[1]?.again();
  assert.deepEqual(
    now.failures.map((one) => one.trying),
    [false, true],
  );
  await now.failures[0]?.again();
  assert.deepEqual(left(), [["2", "settled", 0]]);
  gate.resolve();
  await trying;
  assert.deepEqual(left(), []);
});

void test("the same change that fails anew shows first, and says that it failed again", async () => {
  const { save, left } = frame();
  await save(FIRST, "pinned", failing(1).change);
  await save(SECOND, "pinned", failing(1).change);
  await save(FIRST, "pinned", failing(1).change);
  assert.deepEqual(left(), [
    ["2", "pinned", 0],
    ["1", "pinned", 1],
  ]);
});

void test("a later change that is saved ends a failed undo, which would put back an older state", async () => {
  const { save, left } = frame();
  await save(FIRST, "undone", failing(1).change);
  await save(SECOND, "undone", failing(1).change);
  await save(FIRST, "renamed", failing(1).change);
  assert.equal(left().length, 3, "one that failed changed nothing");
  await save(FIRST, "pinned", failing(0).change);
  assert.deepEqual(left(), [
    ["2", "undone", 0],
    ["1", "renamed", 0],
  ]);
});

void test("a deleted application leaves no failure to try again, and another one keeps its own", async () => {
  const { save, left } = frame();
  await save(FIRST, "pinned", failing(1).change);
  await save(FIRST, "renamed", failing(1).change);
  await save(SECOND, "renamed", failing(1).change);
  await save(FIRST, "deleted", failing(1).change);
  assert.equal(left().length, 4, "a delete that failed leaves all as it was");
  await save(FIRST, "deleted", failing(0).change);
  assert.deepEqual(left(), [["2", "renamed", 0]]);
});

void test("an undo that finds a later change in its place goes without a word", async () => {
  const { now, save, left } = frame();
  const answers = { late: false };
  await save(FIRST, "undone", async () => {
    if (!answers.late) throw new Error("The disk is full");
    return false;
  });
  await save(FIRST, "renamed", failing(1).change);
  answers.late = true;
  await now.failures[0]?.again();
  assert.deepEqual(left(), [["1", "renamed", 0]]);
  assert.equal(now.saved, 0, "nothing was saved");
});

void test("a delete and an archive ask again, and nothing else does", () => {
  assert.deepEqual([asksAgain("deleted"), asksAgain("archived")], ["delete", "archive"]);
  assert.equal(asksAgain("pinned"), undefined);
});
