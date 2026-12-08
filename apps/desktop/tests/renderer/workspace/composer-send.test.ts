// What the message box may send. Enter sends as the button does, so a box whose button is off
// sends nothing on Enter either.
import assert from "node:assert/strict";
import { test } from "node:test";
import { sendStateOf } from "../../../src/renderer/workspace/composer-send.ts";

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
