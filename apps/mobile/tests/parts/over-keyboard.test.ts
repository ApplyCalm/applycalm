import assert from "node:assert/strict";
import { test } from "node:test";
import { liftOver } from "../../src/parts/over-keyboard.ts";

const ROOM = { top: 100, bottom: 500 };

void test("a part the keyboard covers moves up until it is clear of it", () => {
  assert.equal(liftOver({ top: 300, bottom: 540 }, ROOM), 52);
  assert.equal(liftOver({ top: 200, bottom: 400 }, ROOM), 0);
});

void test("a part taller than the room never moves its top out of sight", () => {
  assert.equal(liftOver({ top: 130, bottom: 900 }, ROOM), 30);
  assert.equal(liftOver({ top: 40, bottom: 900 }, ROOM), 0);
});
