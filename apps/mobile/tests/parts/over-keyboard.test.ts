import assert from "node:assert/strict";
import { test } from "node:test";
import { liftOver, typedPart } from "../../src/parts/over-keyboard.ts";

const ROOM = { top: 100, bottom: 500 };

void test("a part the keyboard covers moves up until it is clear of it", () => {
  assert.equal(liftOver({ top: 300, bottom: 540 }, ROOM), 52);
  assert.equal(liftOver({ top: 200, bottom: 400 }, ROOM), 0);
});

void test("a part taller than the room never moves its top out of sight", () => {
  assert.equal(liftOver({ top: 130, bottom: 900 }, ROOM), 30);
  assert.equal(liftOver({ top: 40, bottom: 900 }, ROOM), 0);
});

/** A page that notes each part it moved for. */
function page() {
  const moved: string[] = [];
  const typed = typedPart<string>();
  typed.movesBy((part) => void moved.push(part));
  return { moved, typed };
}

void test("the page moves for the part typed in, and again as that part or the room changes", () => {
  const { moved, typed } = page();
  typed.changed("lower");
  typed.roomChanged();
  assert.deepEqual(moved, []);
  typed.typesIn("lower");
  // The answer grew by a line, and then the keyboard came up.
  typed.changed("lower");
  typed.roomChanged();
  assert.deepEqual(moved, ["lower", "lower", "lower"]);
  typed.changed("upper");
  assert.equal(moved.length, 3);
});

void test("a part whose field is gone moves the page no more", () => {
  const { moved, typed } = page();
  typed.typesIn("lower");
  typed.left("lower");
  typed.changed("lower");
  typed.roomChanged();
  assert.deepEqual(moved, ["lower"]);
});

void test("the field typed in last is the one that counts, whichever tells first", () => {
  const { moved, typed } = page();
  typed.typesIn("lower");
  typed.typesIn("upper");
  // The field that lost the focus says so after the other one has it.
  typed.left("lower");
  typed.roomChanged();
  assert.deepEqual(moved, ["lower", "upper", "upper"]);
});
