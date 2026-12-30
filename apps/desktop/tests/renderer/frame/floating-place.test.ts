import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FIRST_PLACE,
  FLOATING_WIDTH,
  floats,
  keptPlace,
  movedBy,
  placeIn,
  type Room,
  roomUnder,
  sizeIn,
  STEP,
  stepOf,
} from "../../../src/renderer/frame/floating-place.ts";

/** A window with the sidebar alone beside the page. */
const OPEN: Room = { width: 1400, height: 900, start: 248 };
/** A window as narrow as the app lets it be with the sidebar wide open. */
const NARROW: Room = { width: 508, height: 900, start: 248 };
/** The view of a tab as wide as it can be, under its bar. */
const VIEW = { width: FLOATING_WIDTH, height: 200 };

void test("the view starts at the end and the foot of its room", () => {
  assert.deepEqual(placeIn(FIRST_PLACE, OPEN, VIEW), { end: 12, foot: 12 });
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
  assert.deepEqual(placeIn({ end: -500, foot: -500 }, OPEN, VIEW), { end: 12, foot: 12 });
  const far = placeIn({ end: 5000, foot: 5000 }, OPEN, VIEW);
  assert.deepEqual(far, { end: 1400 - 248 - FLOATING_WIDTH - 12, foot: 900 - 200 - 12 });
});

void test("the picture's frame takes the tab's shape, down to the width the bar needs", () => {
  assert.deepEqual(sizeIn(OPEN, { width: 800, height: 600 }), { width: 320, height: 240 });
  assert.deepEqual(sizeIn(OPEN, { width: 900, height: 1000 }), { width: 288, height: 320 });
  assert.deepEqual(sizeIn(OPEN, { width: 400, height: 1000 }), { width: 240, height: 320 });
});

void test("a small window makes it smaller, and it stays whole", () => {
  const small = { width: 1100, height: 700, start: 248 };
  assert.deepEqual(sizeIn(small, { width: 800, height: 600 }), { width: 240, height: 180 });
  assert.deepEqual(sizeIn(small, { width: 1600, height: 800 }), { width: 320, height: 160 });
  const { width } = sizeIn(NARROW, { width: 1600, height: 800 });
  assert.equal(width, 236);
  assert.deepEqual(placeIn({ end: 5000, foot: 12 }, NARROW, { width, height: 200 }), FIRST_PLACE);
});

void test("the page leaves room under it at the foot, and none once it was moved up", () => {
  assert.equal(roomUnder(FIRST_PLACE, 300), 324);
  assert.equal(roomUnder({ end: 12, foot: 60 }, 300), 372);
  assert.equal(roomUnder({ end: 12, foot: 400 }, 300), 0);
});

const closed = (...ids: string[]) => ({ shown: undefined, closed: ids });

void test("a closed view stays closed until its application was open or another one is at work", () => {
  assert.deepEqual(floats(["7"], closed("7"), undefined), closed("7"));
  assert.deepEqual(floats([], closed("7"), undefined), closed("7"), "between two turns");
  assert.deepEqual(floats(["7"], closed("7"), "8"), closed("7"), "another application is open");
  assert.deepEqual(floats(["7"], closed("7"), "7"), { shown: "7", closed: [] });
  assert.deepEqual(floats(["8"], closed("7"), undefined), { shown: "8", closed: [] });
  assert.deepEqual(floats(["7"], closed(), undefined), { shown: "7", closed: [] });
});

void test("with several at work the view keeps to one for as long as the agent works in it", () => {
  const first = floats(["7"], closed(), undefined);
  assert.equal(floats(["6", "7"], first, undefined).shown, "7");
  assert.equal(floats(["6"], first, undefined).shown, "6");
  // Closing it leaves out all that are at work then, and those that start beside them.
  assert.deepEqual(floats(["6", "7"], closed("6", "7"), undefined), closed("6", "7"));
  assert.deepEqual(floats(["6"], closed("6", "7"), undefined), closed("6", "7"));
  assert.deepEqual(floats(["6", "7", "8"], closed("6", "7"), undefined), closed("6", "7"));
  assert.equal(floats(["8"], closed("6", "7"), undefined).shown, "8", "once none of them works");
  // The person opened one of them, so they want the view again.
  assert.deepEqual(floats(["6", "7"], closed("6", "7"), "7"), { shown: "7", closed: [] });
});
