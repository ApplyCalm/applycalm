// What the message box may send. Enter sends as the button does, so a box whose button is off
// sends nothing on Enter either.
import assert from "node:assert/strict";
import { test } from "node:test";
import { enterDoes, sendStateOf } from "../../../src/renderer/workspace/composer-send.ts";

const LINE = "Lead with the map work.";
const written = (text: string) => text.trim() !== "";

void test("a box sends what its rule allows, and shows Send off for the rest", () => {
  assert.deepEqual(sendStateOf({ off: false, sends: true, canSend: written }, LINE), {
    ready: true,
    sendOff: false,
  });
  assert.deepEqual(sendStateOf({ off: false, sends: true, canSend: written }, "  "), {
    ready: false,
    sendOff: true,
  });
  assert.deepEqual(sendStateOf({ off: false, sends: true }, ""), { ready: true, sendOff: false });
});

void test("a box that is off sends nothing, whatever is written", () => {
  assert.deepEqual(sendStateOf({ off: true, sends: true, canSend: written }, LINE), {
    ready: false,
    sendOff: true,
  });
});

void test("a drawn box sends nothing, and its button does not show off", () => {
  assert.deepEqual(sendStateOf({ off: false, sends: false }, LINE), {
    ready: false,
    sendOff: false,
  });
});

const ENTER = {
  key: "Enter",
  shiftKey: false,
  altKey: false,
  repeat: false,
  isComposing: false,
  keyCode: 13,
};

// T3 Code's rule (composer-logic.ts, composerSubmissionIntentForKey), which the council asked for.
// The rule reads no Ctrl and no Cmd, so Enter with either sends, as it does in T3 Code.
void test("Enter sends, and any other key is left to the field", () => {
  assert.equal(enterDoes(ENTER), "send");
  assert.equal(enterDoes({ ...ENTER, key: "a", keyCode: 65 }), "leave");
});

void test("Enter with Shift or Alt is left to the field", () => {
  assert.equal(enterDoes({ ...ENTER, shiftKey: true }), "leave");
  assert.equal(enterDoes({ ...ENTER, altKey: true }), "leave");
});

void test("an Enter that belongs to an input method is left to it", () => {
  assert.equal(enterDoes({ ...ENTER, isComposing: true }), "leave");
  // Chromium reports the Enter that picks a candidate with key code 229 and isComposing false.
  assert.equal(enterDoes({ ...ENTER, keyCode: 229 }), "leave");
});

void test("a held Enter sends once and writes no line after it", () => {
  assert.equal(enterDoes({ ...ENTER, repeat: true }), "nothing");
});
