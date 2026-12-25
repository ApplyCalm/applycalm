// What stays over the lists while the connection is away or a press has not gone in.
import assert from "node:assert/strict";
import { test } from "node:test";
import { overLists } from "../../src/screens/pinned.ts";

const now = { closed: false, slow: false, told: undefined };

void test("a lost connection says that the last press was lost only when it took one with it", () => {
  assert.deepEqual(overLists({ ...now, closed: true, told: "lost" }), ["lost"]);
  // The computer answered that press before the connection ended.
  assert.deepEqual(overLists({ ...now, closed: true, told: "notTaken" }), ["old", "told"]);
  assert.deepEqual(overLists({ ...now, closed: true }), ["old"]);
});

void test("with a connection the person reads what became of a press, or that it is on its way", () => {
  assert.deepEqual(overLists(now), []);
  assert.deepEqual(overLists({ ...now, slow: true }), ["slow"]);
  assert.deepEqual(overLists({ ...now, told: "notTaken" }), ["told"]);
  // The list has not come yet, which takes the line away.
  assert.deepEqual(overLists({ ...now, told: "lost" }), ["told"]);
});
