// The picture of the page while a pane's edge is dragged: when it shows, and when a placement of
// the native view drops it.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dragEnded,
  NO_STILL,
  placedBack,
  stillFor,
  taken,
} from "../../../src/renderer/workspace/drag-still.ts";

const TAB = "1 https://jobs.example/orchard-lane/apply";
const STILL = { src: "data:image/png;base64,AAAA", width: 632, height: 712, tab: TAB };

void test("the picture holds the page's place while the drag goes on", () => {
  const held = taken(STILL);
  assert.deepEqual(held, { still: STILL, away: true });
  // A placement sent in the drag's first frames can answer after the picture came, and drops nothing.
  assert.equal(placedBack(held), held);
});

void test("once the drag ends, the view's placement drops the picture", () => {
  const over = dragEnded(taken(STILL));
  assert.deepEqual(over, { still: STILL, away: false });
  assert.equal(placedBack(over), NO_STILL);
  assert.deepEqual(dragEnded(NO_STILL), NO_STILL);
});

void test("a picture of a page the tab has since left is not drawn", () => {
  const held = taken(STILL);
  assert.equal(stillFor(held, TAB), STILL);
  assert.equal(stillFor(held, "1 https://jobs.example/orchard-lane/thanks"), undefined);
  assert.equal(stillFor(held, "2 https://jobs.example/orchard-lane/apply"), undefined);
  assert.equal(stillFor(NO_STILL, TAB), undefined);
});
