import assert from "node:assert/strict";
import { it } from "node:test";
import { outlineOf } from "../src/outline.ts";

const COLOUR = { r: 200, g: 66, b: 0 };

void it("outlines a box in the colour, over a light fill of it", () => {
  const drawn = outlineOf({ x: 10.4, y: 20, width: 100, height: 30.6 }, COLOUR, 1);
  assert.deepEqual(drawn, {
    x: 10,
    y: 20,
    width: 100,
    height: 31,
    color: { r: 200, g: 66, b: 0, a: 0.1 },
    outlineColor: { r: 200, g: 66, b: 0, a: 1 },
  });
});

void it("gives the box in the pixels of a display that draws two dots for each", () => {
  const { x, y, width, height } = outlineOf({ x: 10, y: 20, width: 100, height: 30 }, COLOUR, 2);
  assert.deepEqual({ x, y, width, height }, { x: 5, y: 10, width: 50, height: 15 });
});
