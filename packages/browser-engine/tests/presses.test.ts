// When a form a page sends may leave its tab (ARCHITECTURE §4.4): only on the person's own press.
// The presses themselves, and the forms a real tab sends, are tested in apps/desktop/tests/e2e.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PRESS_COUNTS_MS, postMayLeave, presses, pressesIn } from "../src/presses.ts";

void test("a form leaves only within the time a press counts after the person's own press", () => {
  assert.equal(postMayLeave(0, false), true);
  assert.equal(postMayLeave(PRESS_COUNTS_MS, false), true);
  assert.equal(postMayLeave(PRESS_COUNTS_MS + 1, false), false);
});

void test("a page that sends its form with no press of the person's sends none", () => {
  assert.equal(postMayLeave(undefined, false), false);
});

void test("a form sent while an act of the agent's runs never leaves, even just after a press", () => {
  assert.equal(postMayLeave(0, true), false);
  assert.equal(postMayLeave(undefined, true), false);
});

void test("a press the clock puts after the form was sent counts for nothing", () => {
  assert.equal(postMayLeave(-1, false), false);
});

void test("a pressed button or key is a press, and moving the pointer or the wheel is not", () => {
  assert.deepEqual(
    ["mouseDown", "keyDown", "mouseMove", "mouseUp", "mouseWheel", "keyUp", "char"].filter(presses),
    ["mouseDown", "keyDown"],
  );
});

const reaches = (key: string, defaultPrevented = false) =>
  pressesIn({ defaultPrevented }, { type: "keyDown", key });

void test("a key such as Cmd, Ctrl or Shift on its own, or one ApplyCalm took, is no press in the page", () => {
  const alone = ["Meta", "Control", "Shift", "Alt", "AltGraph", "CapsLock", "Fn"];
  assert.deepEqual(
    [...alone, "f", "Enter", " "].filter((key) => reaches(key)),
    ["f", "Enter", " "],
  );
  assert.equal(reaches("f", true), false);
  assert.equal(pressesIn({ defaultPrevented: false }, { type: "mouseDown" }), true);
});
