// What a change of an application that could not be saved leaves for the notice, and its Try again.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type JobFailure, savesTo } from "../../../src/renderer/frame/save-failure.ts";

/** The notice's failure as the frame holds it, with the way to change it. */
function frame() {
  const now: { failed: JobFailure | undefined } = { failed: undefined };
  return {
    now,
    save: savesTo((change) => {
      now.failed = change(now.failed);
    }),
  };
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

void test("a change that is saved leaves nothing to say", async () => {
  const { now, save } = frame();
  await save("Garden Planner", failing(0).change);
  assert.equal(now.failed, undefined);
});

void test("a change that failed is named, and trying again makes the same change", async () => {
  const { now, save } = frame();
  const { tries, change } = failing(2);
  await save("Garden Planner", change);
  assert.equal(now.failed?.role, "Garden Planner");
  assert.equal(now.failed?.tries, 0);
  await now.failed?.again();
  assert.equal(now.failed?.tries, 1);
  assert.equal(now.failed?.role, "Garden Planner");
  await now.failed?.again();
  assert.equal(now.failed, undefined);
  assert.equal(tries.count, 3);
});

void test("a later change of the same application that is saved ends its notice", async () => {
  const { now, save } = frame();
  await save("Garden Planner", failing(1).change);
  await save("Billing Analyst", failing(0).change);
  assert.equal(now.failed?.role, "Garden Planner");
  await save("Garden Planner", failing(0).change);
  assert.equal(now.failed, undefined);
});

void test("trying one again leaves the notice of another that failed meanwhile", async () => {
  const { now, save } = frame();
  await save("Garden Planner", failing(1).change);
  const first = now.failed;
  await save("Billing Analyst", failing(1).change);
  await first?.again();
  assert.equal(now.failed?.role, "Billing Analyst");
});
