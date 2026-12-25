import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FIRST_PLACE,
  FLOATING_WIDTH,
  keptPlace,
  movedBy,
  placeIn,
  type Room,
  STEP,
  stepOf,
  widthIn,
} from "../../../src/renderer/frame/floating-place.ts";

/** A window with the sidebar alone beside the page. */
const OPEN: Room = { width: 1400, height: 900, start: 248 };
/** A window as narrow as the app lets it be with the sidebar wide open. */
const NARROW: Room = { width: 548, height: 900, start: 248 };

void test("the view starts at the end and the foot of its room", () => {
  assert.deepEqual(placeIn(FIRST_PLACE, OPEN, 200), { end: 12, foot: 12 });
  assert.deepEqual(keptPlace(null), FIRST_PLACE);
  assert.deepEqual(keptPlace("{}"), FIRST_PLACE);
  assert.deepEqual(keptPlace('{"end":80,"foot":40}'), { end: 80, foot: 40 });
});

void test("it moves with the pointer in both directions", () => {
  const from = { end: 100, foot: 100 };
  assert.deepEqual(movedBy(from, 30, 20, false), { end: 70, foot: 80 });
  assert.deepEqual(movedBy(from, 30, 20, true), { end: 130, foot: 80 });
});

void test("the arrow keys move it a step, and no other key does", () => {
  assert.deepEqual(stepOf("ArrowLeft"), [-STEP, 0]);
  assert.deepEqual(stepOf("ArrowDown"), [0, STEP]);
  assert.equal(stepOf("Enter"), undefined);
});

void test("no part of it leaves its room", () => {
  assert.deepEqual(placeIn({ end: -500, foot: -500 }, OPEN, 200), { end: 12, foot: 12 });
  const far = placeIn({ end: 5000, foot: 5000 }, OPEN, 200);
  assert.deepEqual(far, { end: 1400 - 248 - FLOATING_WIDTH - 12, foot: 900 - 200 - 12 });
});

void test("a narrow window makes it narrower, and it stays whole", () => {
  assert.equal(widthIn(OPEN), FLOATING_WIDTH);
  assert.equal(widthIn(NARROW), 276);
  assert.deepEqual(placeIn({ end: 5000, foot: 12 }, NARROW, 200), { end: 12, foot: 12 });
});
