// Backspace at the start of a message field.
import assert from "node:assert/strict";
import { test } from "node:test";
import { erasesBefore } from "../../../src/renderer/workspace/field-start.ts";

const PRESS = {
  key: "Backspace",
  keyCode: 8,
  nativeEvent: { isComposing: false },
  currentTarget: { selectionStart: 0, selectionEnd: 0 },
};

void test("Backspace before the first word takes away what stands before it, and nothing else does", () => {
  assert.equal(erasesBefore(PRESS), true);
  assert.equal(erasesBefore({ ...PRESS, key: "Delete" }), false);
  for (const [selectionStart, selectionEnd] of [
    [1, 1],
    [0, 3],
  ] as const)
    assert.equal(
      erasesBefore({ ...PRESS, currentTarget: { selectionStart, selectionEnd } }),
      false,
    );
});

void test("a Backspace of an input method is for the word it composes", () => {
  assert.equal(erasesBefore({ ...PRESS, nativeEvent: { isComposing: true } }), false);
  assert.equal(erasesBefore({ ...PRESS, keyCode: 229 }), false);
});
