// A move of an application out of work, whose answer can come after the person went on. Made-up data
// only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { justApplied } from "../../../src/renderer/applications/just-applied.ts";
import { moved } from "../../../src/renderer/workspace/live-actions.ts";

const JOB = { id: "4", role: "Cartographer" };

/** The app on the page of `JOB`, whose move waits until the test answers it. */
function page() {
  let at = "#workspace/4";
  const answer = Promise.withResolvers<boolean>();
  const go = (to: string) => {
    at = to;
  };
  const move = () =>
    moved(JOB, "applied", { current: () => at, go }, { moveApplication: () => answer.promise });
  return { answer, go, move, at: () => at };
}

void test("an application moved out of work opens its record", async () => {
  const { answer, move, at } = page();
  const moving = move();
  answer.resolve(true);
  await moving;
  assert.equal(at(), "#applications/4");
});

void test("a move kept after the person went to another application leaves them there", async () => {
  justApplied.over(JOB.id);
  const { answer, go, move, at } = page();
  const moving = move();
  go("#workspace/9");
  answer.resolve(true);
  await moving;
  assert.equal(at(), "#workspace/9");
  assert.equal(justApplied.is(JOB.id), true, "its record still says so when they open it");
});
