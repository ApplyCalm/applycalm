// A message box's draft outlives the box, and so does a read of a file attached to it: a box of the
// same application drawn after a switch knows the read is under way, and its Send waits for the
// picture (council on PR 221).
import assert from "node:assert/strict";
import { test } from "node:test";
import { reads, whileRead } from "../../../src/renderer/workspace/box-draft.ts";

void test("a read begun in an application's box is under way for the box drawn after a switch, until it ends", async () => {
  const held = Promise.withResolvers<void>();
  const reading = whileRead("7", () => held.promise);
  assert.equal(reads.get("7"), 1);
  assert.equal(reads.get("8"), 0);
  held.resolve();
  await reading;
  assert.equal(reads.get("7"), 0);
});

void test("a read that fails ends all the same", async () => {
  await assert.rejects(
    whileRead("9", () => Promise.reject(new Error("Unread picture"))),
    /Unread picture/,
  );
  assert.equal(reads.get("9"), 0);
});
