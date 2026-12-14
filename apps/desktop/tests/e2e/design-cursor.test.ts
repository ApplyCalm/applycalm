import assert from "node:assert/strict";
import { test } from "node:test";
import { cursorFaults, designFaults } from "./design.ts";
import { block, page } from "./design-fixtures.ts";

/** A button 80 by 32 px at 16, 16 that shows `cursor` under the pointer. */
const button = (cursor: string, pressable = true) =>
  block(0, 16, 16, {
    name: 'button "Save"',
    control: "button",
    pressable,
    cursor,
    box: { x: 16, y: 16, width: 80, height: 32 },
  });

void test("a button that shows the arrow under the pointer is found, and one with the hand is not", () => {
  assert.deepEqual(cursorFaults([page, button("default")]), [
    `button "Save" shows the default cursor, where a control shows the hand`,
  ]);
  assert.deepEqual(cursorFaults([page, button("auto")]), [
    `button "Save" shows the auto cursor, where a control shows the hand`,
  ]);
  assert.deepEqual(cursorFaults([page, button("pointer")]), []);
});

void test("a handle that resizes shows the way it drags, and a switched-off button the arrow", () => {
  assert.deepEqual(cursorFaults([page, button("col-resize"), button("ew-resize")]), []);
  assert.deepEqual(cursorFaults([page, button("default", false)]), []);
});

void test("the design review finds a button without the hand", () => {
  assert.match(designFaults([page, button("default")]).join("\n"), /default cursor/);
});
