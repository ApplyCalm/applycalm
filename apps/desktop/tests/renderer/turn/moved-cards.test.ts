// Which cards of Your turn take no press for a moment (moved-cards.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { hasMoved } from "../../../src/renderer/turn/moved-cards.ts";

const STOOD = { x: 300, y: 120, width: 640, asks: "2026-12-20T08:00:00.000Z", scrolled: 0 };

void test("a card that just came up or asks about something else is a new one", () => {
  assert.equal(hasMoved(undefined, STOOD), true);
  assert.equal(hasMoved(STOOD, { ...STOOD, asks: "2026-12-20T09:00:00.000Z" }), true);
});

void test("a card that moved or got narrower has other buttons under the pointer", () => {
  for (const change of [{ y: 160 }, { y: 80 }, { x: 260 }, { width: 380 }])
    assert.equal(hasMoved(STOOD, { ...STOOD, ...change }), true, JSON.stringify(change));
});

void test("one that stands as it did, or a few pixels off, takes the press", () => {
  assert.equal(hasMoved(STOOD, STOOD), false);
  assert.equal(hasMoved(STOOD, { ...STOOD, y: 124 }), false);
});

void test("a card that went with the person's own scroll has not moved", () => {
  const before = { x: 10, y: 400, width: 600, asks: "", scrolled: 0 };
  // The browser tells of a scroll a frame later than a press can come.
  assert.equal(hasMoved(before, { ...before, y: 300, scrolled: 100 }), false);
  assert.equal(hasMoved(before, { ...before, y: 340, scrolled: 100 }), true);
  // One the browser kept in sight, as something came in above it, stands where it stood.
  assert.equal(hasMoved(before, { ...before, scrolled: 80 }), false);
});
