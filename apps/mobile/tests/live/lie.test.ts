// Where a finger lands on the page, at every zoom of the picture.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Lie, moved, pinched, placeAt, WHOLE, within } from "../../src/live/lie.ts";

/** A phone's room for the picture, and a page of the computer's width, shown at 0.4 of its size. */
const ROOM = { width: 400, height: 600 };
const WIDE = { width: 1000, height: 800 };
/** A page as wide as the phone and as high as its room. */
const NARROW = { width: 400, height: 600 };

void test("a whole picture is as wide as the room, and a tap lands on the page's own pixel", () => {
  assert.deepEqual(placeAt({ x: 0, y: 0 }, WHOLE, ROOM, WIDE), { x: 0, y: 0 });
  assert.deepEqual(placeAt({ x: 200, y: 160 }, WHOLE, ROOM, WIDE), { x: 500, y: 400 });
  // The last pixel is still on the page, and what is past the picture is on none.
  assert.deepEqual(placeAt({ x: 399.9, y: 319.9 }, WHOLE, ROOM, WIDE), { x: 999, y: 799 });
  assert.equal(placeAt({ x: 200, y: 320 }, WHOLE, ROOM, WIDE), undefined);
  assert.equal(placeAt({ x: -1, y: 10 }, WHOLE, ROOM, WIDE), undefined);
});

void test("a tap on a picture zoomed in lands where the finger was, also near an edge", () => {
  const corner: Lie = { zoom: 2, x: -400, y: -600 };
  assert.deepEqual(placeAt({ x: 399, y: 599 }, corner, ROOM, NARROW), { x: 399, y: 599 });
  assert.deepEqual(placeAt({ x: 0, y: 0 }, corner, ROOM, NARROW), { x: 200, y: 300 });
  assert.deepEqual(placeAt({ x: 100, y: 50 }, { zoom: 4, x: -30, y: -10 }, ROOM, NARROW), {
    x: 32,
    y: 15,
  });
});

void test("two fingers zoom in on what lies between them, and no edge comes into the room", () => {
  const from = { centre: { x: 100, y: 200 }, apart: 50 };
  const twice = pinched(WHOLE, from, { centre: { x: 100, y: 200 }, apart: 100 });
  assert.deepEqual(twice, { zoom: 2, x: -100, y: -200 });
  const under = placeAt({ x: 100, y: 200 }, twice, ROOM, NARROW);
  assert.deepEqual(under, placeAt({ x: 100, y: 200 }, WHOLE, ROOM, NARROW));
  // The fingers move together too, and take the picture with them.
  assert.deepEqual(pinched(WHOLE, from, { centre: { x: 90, y: 170 }, apart: 100 }), {
    zoom: 2,
    x: -110,
    y: -230,
  });
  assert.equal(pinched(WHOLE, from, { ...from, apart: 5000 }).zoom, 4);
  assert.equal(pinched(twice, from, { ...from, apart: 1 }).zoom, 1);
  assert.deepEqual(within({ zoom: 1, x: 30, y: -40 }, ROOM, NARROW), WHOLE);
  assert.deepEqual(within({ zoom: 2, x: -900, y: 20 }, ROOM, NARROW), { zoom: 2, x: -400, y: 0 });
  // A picture lower than the room stays at its top.
  assert.deepEqual(within({ zoom: 1.5, x: 0, y: -100 }, ROOM, WIDE), { zoom: 1.5, x: 0, y: 0 });
});

void test("a finger moves a picture zoomed in up to its edge, and the page by the rest", () => {
  const whole = moved(WHOLE, { x: 0, y: -30 }, ROOM, NARROW);
  assert.deepEqual(whole, { lie: WHOLE, rest: { x: 0, y: -30 } });
  const near: Lie = { zoom: 2, x: -100, y: -590 };
  assert.deepEqual(moved(near, { x: 20, y: -30 }, ROOM, NARROW), {
    lie: { zoom: 2, x: -80, y: -600 },
    rest: { x: 0, y: -20 },
  });
});
