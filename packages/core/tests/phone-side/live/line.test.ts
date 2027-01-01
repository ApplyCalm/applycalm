import assert from "node:assert/strict";
import { test } from "node:test";
import { endedOf, lineOf } from "../../../src/phone-side/live/line.ts";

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
  drawn: true,
  late: false,
  review: false,
  wentOut: false,
} as const;

void test("the line under the page says why nobody can tap, then what a tap did, then who drives", () => {
  assert.equal(lineOf({ ...NOW, locked: "pointing", told: "missed", working: true }), "pointing");
  assert.equal(lineOf({ ...NOW, told: "missed", yours: true }), "missed");
  assert.equal(lineOf({ ...NOW, yours: true, working: true }), "yours");
  assert.equal(lineOf({ ...NOW, working: true }), "working");
  // Take control under it says all there is of a page nobody holds.
  assert.equal(lineOf(NOW), undefined);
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
  // A page that waits for its answer sends no picture, and Take control is off without one.
  assert.equal(lineOf({ ...NOW, box, drawn: false }), "messageThere");
});

void test("a page that did not open or stopped working is named, whoever drives", () => {
  for (const ended of ["notOpened", "crashed"] as const) {
    assert.equal(lineOf({ ...NOW, ended, yours: true }), ended);
  }
  // Someone without control has to take it first.
  assert.equal(lineOf({ ...NOW, ended: "notOpened", working: true }), "takeNotOpened");
  assert.equal(lineOf({ ...NOW, ended: "crashed", working: true }), "takeCrashed");
  // Take control is off without a picture, so only the computer can load the page again.
  assert.equal(lineOf({ ...NOW, ended: "crashed", drawn: false }), "crashedThere");
  assert.equal(lineOf({ ...NOW, ended: "notOpened", drawn: false }), "notOpenedThere");
  assert.equal(lineOf({ ...NOW, ended: "crashed", drawn: false, yours: true }), "crashed");
  assert.equal(lineOf({ ...NOW, ended: "notOpened", told: "taken" }), "taken");
  // A crash takes the page from the person too, and says why they lost it.
  assert.equal(lineOf({ ...NOW, ended: "crashed", told: "taken" }), "takeCrashed");
  assert.equal(lineOf({ ...NOW, ended: "crashed", locked: "pointing" }), "pointing");
  const bar = { tab: 5, canGoBack: false, canGoForward: false, loading: false };
  assert.equal(endedOf(undefined), undefined);
  assert.equal(endedOf(bar), undefined);
  assert.equal(endedOf({ ...bar, failed: "ERR_FAILED" }), "notOpened");
  assert.equal(endedOf({ ...bar, crashed: true }), "crashed");
  // Reload is under way, so what ended before is over.
  assert.equal(endedOf({ ...bar, loading: true, crashed: true }), undefined);
});

void test("a form that is ready is the person's to send, once they have control", () => {
  const review = { ...NOW, review: true };
  assert.equal(lineOf(review), undefined);
  assert.equal(lineOf({ ...review, yours: true }), "review");
  assert.equal(lineOf({ ...review, yours: true, held: true }), "held");
  // Until someone says whether it arrived, nothing asks them to send it once more.
  assert.equal(lineOf({ ...review, yours: true, wentOut: true }), "formSent");
  assert.equal(lineOf({ ...NOW, yours: true, wentOut: true }), "formSent");
  assert.equal(lineOf({ ...NOW, yours: true, wentOut: true, held: true }), "held");
  assert.equal(lineOf({ ...NOW, wentOut: true }), undefined);
});

void test("a button the computer has not answered yet is said over who drives", () => {
  assert.equal(lineOf({ ...NOW, asks: true }), "asks");
  assert.equal(lineOf({ ...NOW, asks: true, yours: true, held: true }), "asks");
  assert.equal(lineOf({ ...NOW, asks: true, ready: false }), undefined);
});

void test("without a connection it says nothing of who drives, only what may be lost", () => {
  assert.equal(lineOf({ ...NOW, ready: false, working: true }), undefined);
  assert.equal(lineOf({ ...NOW, ready: false, told: "lost" }), "lost");
  assert.equal(lineOf({ ...NOW, ready: false, told: "cut" }), "cut");
  assert.equal(lineOf({ ...NOW, ready: false, told: "maybeSent" }), "maybeSent");
});

void test("a page whose picture does not come says where to look instead", () => {
  const late = { ...NOW, drawn: false, late: true };
  assert.equal(lineOf(late), "late");
  assert.equal(lineOf({ ...late, working: true }), "late");
  // Why it does not come is said first, where the computer told.
  assert.equal(lineOf({ ...late, ended: "crashed" }), "crashedThere");
  assert.equal(lineOf({ ...late, locked: "pointing" }), "pointing");
  // A form that waits for them is what they can still do something about.
  assert.equal(lineOf({ ...late, held: true, yours: true }), "held");
  assert.equal(lineOf({ ...late, yours: true }), "late");
});
