// A message box's draft outlives the box, and so does a read of a file attached to it: a box of the
// same application drawn after a switch knows the read is under way, and its Send waits for the
// picture (council on PR 221).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  boxes,
  reads,
  whileRead,
  waiting,
  cancelWaiting,
} from "../../../src/renderer/workspace/box-draft.ts";

void test("removing one replacement frees only its place while two drafts are reading", async () => {
  const hold = Promise.withResolvers<void>();
  const first = whileRead("1", () => hold.promise);
  const second = whileRead("2", () => hold.promise);
  const stop = new AbortController();
  const removed = whileRead("3", () => assert.fail("read a removed file"), stop.signal);
  const later = whileRead("3", async () => "kept");
  try {
    assert.equal(waiting.get("3"), 2);
    stop.abort();
    assert.equal(waiting.get("3"), 1);
    await removed;
    assert.equal(reads.get("3"), 1);
    assert.equal(reads.get("1"), 1);
    assert.equal(reads.get("2"), 1);
  } finally {
    hold.resolve();
    await Promise.all([first, second, removed, later]);
  }
  assert.equal(await later, "kept");
  assert.equal(reads.get("3"), 0);
});

void test("cancelling a third draft releases its Send without reading or cancelling the others", async () => {
  const hold = Promise.withResolvers<void>();
  const first = whileRead("1", () => hold.promise);
  const second = whileRead("2", () => hold.promise);
  const third = whileRead("3", () => assert.fail("read a cancelled file"));
  try {
    assert.equal(waiting.get("3"), 1);
    cancelWaiting("3");
    await third;
    assert.equal(reads.get("3"), 0);
    assert.equal(waiting.get("3"), 0);
    assert.equal(reads.get("1"), 1);
    assert.equal(reads.get("2"), 1);
  } finally {
    hold.resolve();
    await Promise.all([first, second]);
  }
});

void test("two drafts can read independently, with one read each and no third source in memory", async () => {
  const one = Promise.withResolvers<void>();
  const two = Promise.withResolvers<void>();
  const ran: string[] = [];
  const a = whileRead("a", () => {
    ran.push("a");
    return one.promise;
  });
  const later = whileRead("a", async () => {
    ran.push("later");
  });
  const b = whileRead("b", () => {
    ran.push("b");
    return two.promise;
  });
  const c = whileRead("c", async () => {
    ran.push("c");
  });
  try {
    await Promise.resolve();
    assert.deepEqual(ran, ["a", "b"]);
    assert.equal(reads.get("c"), 1);
    two.resolve();
    await b;
    await c;
    assert.deepEqual(ran, ["a", "b", "c"]);
    assert.equal(reads.get("a"), 2);
  } finally {
    two.resolve();
    one.resolve();
    await Promise.all([a, b, c, later]);
  }
  assert.deepEqual(ran, ["a", "b", "c", "later"]);
  assert.equal(reads.get("a"), 0);
});

void test("a read begun in an application's box is under way for the box drawn after a switch, until it ends", async () => {
  const held = Promise.withResolvers<void>();
  const reading = whileRead("7", () => held.promise);
  assert.equal(reads.get("7"), 1);
  assert.equal(reads.get("8"), 0);
  held.resolve();
  await reading;
  assert.equal(reads.get("7"), 0);
});

void test("a preparing photo keeps an otherwise empty draft across a switch", () => {
  const preparing = { name: "item.heic", key: "photo", stop: new AbortController() };
  const empty = boxes.get("photo-only");
  boxes.change("photo-only", (box) => ({ ...box, preparing }));
  try {
    assert.equal(boxes.get("photo-only").preparing, preparing);
    assert.equal(boxes.get("other-draft").preparing, undefined);
  } finally {
    boxes.change("photo-only", () => empty);
  }
});

void test("a read that fails ends all the same", async () => {
  await assert.rejects(
    whileRead("9", () => Promise.reject(new Error("Unread picture"))),
    /Unread picture/,
  );
  assert.equal(reads.get("9"), 0);
});
