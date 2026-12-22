import assert from "node:assert/strict";
import { test } from "node:test";
import { moved, passes } from "../../../src/renderer/cvs/order.ts";

void test("an item moves up, down and to either end, and the others keep their order", () => {
  const list = ["React", "SQL", "Figma", "Zendesk"];
  assert.deepEqual(moved(list, 2, 1), ["React", "Figma", "SQL", "Zendesk"]);
  assert.deepEqual(moved(list, 0, 3), ["SQL", "Figma", "Zendesk", "React"]);
  assert.deepEqual(moved(list, 3, 0), ["Zendesk", "React", "SQL", "Figma"]);
  assert.deepEqual(moved(list, 1, 1), list);
});

void test("a dragged row takes another's place once the pointer is past its middle", () => {
  const row = { top: 100, bottom: 140 };
  assert.deepEqual(
    [110, 120, 130].map((y) => [passes(0, 1, y, row), passes(2, 1, y, row)]),
    [
      [false, true],
      [true, true],
      [true, false],
    ],
  );
  assert.equal(passes(1, 1, 130, row), false);
});
