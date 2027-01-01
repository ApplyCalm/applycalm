import assert from "node:assert/strict";
import { test } from "node:test";
import { heldOn, keyOf, type Pressed, roomsOf } from "../../../../src/renderer/other/live/keys.ts";

const NONE = { repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false };
const key = (name: string, held: Partial<Pressed> = {}): Pressed => ({
  key: name,
  ...NONE,
  ...held,
});

void test("the keys that move in a page go to it, and letters do not", () => {
  const moves = ["Enter", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
  assert.deepEqual(
    moves.map((name) => keyOf(key(name))),
    moves,
  );
  for (const name of ["a", "Backspace", "Escape", "Delete", "toString"])
    assert.equal(keyOf(key(name)), undefined, name);
});

void test("a key held with another one stays here, so Shift and Enter sends no form", () => {
  for (const held of ["ctrlKey", "metaKey", "altKey"] as const)
    assert.equal(keyOf(key("Enter", { [held]: true })), undefined);
  assert.equal(keyOf(key("Tab", { shiftKey: true })), undefined);
  assert.equal(keyOf(key("Enter", { shiftKey: true })), undefined);
});

void test("Enter that is held down counts once, and a key that only moves goes on", () => {
  assert.deepEqual([heldOn(key("Enter")), heldOn(key("Enter", { repeat: true }))], [false, true]);
  assert.equal(heldOn(key("ArrowDown", { repeat: true })), false);
});

void test("Page Down and Page Up scroll less than a room, so a line of it stays in view", () => {
  assert.deepEqual(
    [roomsOf(key("PageDown")), roomsOf(key("PageUp")), roomsOf(key("Home"))],
    [0.9, -0.9, undefined],
  );
  assert.equal(roomsOf(key("PageDown", { metaKey: true })), undefined);
});
