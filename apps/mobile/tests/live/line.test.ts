import assert from "node:assert/strict";
import { test } from "node:test";
import { endedOf, lineOf } from "../../src/live/line.ts";

const NOW = {
  ready: true,
  asks: false,
  locked: null,
  told: undefined,
  ended: undefined,
  box: undefined,
  held: false,
  yours: false,
  working: false,
} as const;

void test("the line under the page says why nobody can tap, then what a tap did, then who drives", () => {
  assert.equal(lineOf({ ...NOW, locked: "pointing", told: "missed", working: true }), "pointing");
  assert.equal(lineOf({ ...NOW, told: "missed", yours: true }), "missed");
  assert.equal(lineOf({ ...NOW, yours: true, working: true }), "yours");
  assert.equal(lineOf({ ...NOW, working: true }), "working");
  assert.equal(lineOf(NOW), "free");
});

void test("a form that ApplyCalm held is said before who drives, and after what a tap did", () => {
  const held = { ...NOW, held: true, yours: true, working: true };
  assert.equal(lineOf(held), "held");
  assert.equal(lineOf({ ...held, yours: false }), "takeToSend");
  assert.equal(lineOf({ ...held, told: "refused" }), "refused");
  // A page whose form waits takes no tap, so it is no use to try again.
  assert.equal(lineOf({ ...held, told: "missed" }), "stands");
  assert.equal(lineOf({ ...held, ended: "crashed" }), "crashed");
});

void test("a page's own message is said to whoever has yet to take the page", () => {
  const box = { id: 1, kind: "alert", message: "Saved" } as const;
  assert.equal(lineOf({ ...NOW, box, working: true }), "message");
  assert.equal(lineOf({ ...NOW, box, yours: true }), "yours");
});

void test("a page that did not open or stopped working is named, whoever drives", () => {
  for (const ended of ["notOpened", "crashed"] as const) {
    assert.equal(lineOf({ ...NOW, ended, yours: true }), ended);
    assert.equal(lineOf({ ...NOW, ended, working: true }), ended);
  }
  assert.equal(lineOf({ ...NOW, ended: "notOpened", told: "taken" }), "taken");
  // A crash takes the page from the person too, and says why they lost it.
  assert.equal(lineOf({ ...NOW, ended: "crashed", told: "taken" }), "crashed");
  assert.equal(lineOf({ ...NOW, ended: "crashed", locked: "pointing" }), "pointing");
  const bar = { tab: 5, canGoBack: false, canGoForward: false, loading: false };
  assert.equal(endedOf(undefined), undefined);
  assert.equal(endedOf(bar), undefined);
  assert.equal(endedOf({ ...bar, failed: "ERR_FAILED" }), "notOpened");
  assert.equal(endedOf({ ...bar, crashed: true }), "crashed");
  // Reload is under way, so what ended before is over.
  assert.equal(endedOf({ ...bar, loading: true, crashed: true }), undefined);
});

void test("a button the computer has not answered yet is said over who drives", () => {
  assert.equal(lineOf({ ...NOW, asks: true }), "asks");
  assert.equal(lineOf({ ...NOW, asks: true, yours: true, held: true }), "asks");
  assert.equal(lineOf({ ...NOW, asks: true, ready: false }), undefined);
});

void test("without a connection it says nothing of who drives, only that a tap may be lost", () => {
  assert.equal(lineOf({ ...NOW, ready: false, working: true }), undefined);
  assert.equal(lineOf({ ...NOW, ready: false, told: "lost" }), "lost");
});
