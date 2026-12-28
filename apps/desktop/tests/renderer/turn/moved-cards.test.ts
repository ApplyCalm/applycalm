// Which cards of Your turn take no press for a moment (moved-cards.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { hasMoved } from "../../../src/renderer/turn/moved-cards.ts";

const STOOD = { x: 300, y: 120, width: 640, asks: "2026-12-20T08:00:00.000Z" };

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
