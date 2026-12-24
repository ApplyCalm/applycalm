import assert from "node:assert/strict";
import { test } from "node:test";
import { lineOf } from "../../src/live/line.ts";

const NOW = { ready: true, locked: null, told: undefined, yours: false, working: false } as const;

void test("the line under the page says why nobody can tap, then what a tap did, then who drives", () => {
  assert.equal(lineOf({ ...NOW, locked: "pointing", told: "missed", working: true }), "pointing");
  assert.equal(lineOf({ ...NOW, told: "missed", yours: true }), "missed");
  assert.equal(lineOf({ ...NOW, yours: true, working: true }), "yours");
  assert.equal(lineOf({ ...NOW, working: true }), "working");
  assert.equal(lineOf(NOW), "free");
});

void test("without a connection it says nothing of who drives, only that a tap may be lost", () => {
  assert.equal(lineOf({ ...NOW, ready: false, working: true }), undefined);
  assert.equal(lineOf({ ...NOW, ready: false, told: "lost" }), "lost");
});
