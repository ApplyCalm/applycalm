// T3 Code's shortcuts of a new thread and of the model picker, as ApplyCalm reads them
// (T3 Code's keybindings.ts and composerShortcuts.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AGENT_PICKER,
  asksNewApplication,
  chordLabel,
  EFFORT,
  heldOrComposing,
  NEW_APPLICATION,
  pressedChord,
} from "../../src/renderer/shortcuts.ts";

const press = (held: Partial<Parameters<typeof pressedChord>[0]>) => ({
  key: "n",
  code: "KeyN",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...held,
});

const startsNew = (held: Partial<Parameters<typeof pressedChord>[0]>, mac: boolean) =>
  asksNewApplication(press(held), mac);

void test("a new application is mod+N or mod+Shift+O, with Cmd on a Mac and Ctrl elsewhere", () => {
  assert.equal(startsNew({ metaKey: true }, true), true);
  assert.equal(startsNew({ ctrlKey: true }, false), true);
  assert.equal(startsNew({ metaKey: true, shiftKey: true, key: "O", code: "KeyO" }, true), true);
  assert.equal(startsNew({ ctrlKey: true, shiftKey: true, key: "O", code: "KeyO" }, false), true);
  assert.equal(startsNew({ ctrlKey: true }, true), false);
  assert.equal(startsNew({ metaKey: true }, false), false);
  assert.equal(startsNew({ metaKey: true, shiftKey: true }, true), false);
  assert.equal(startsNew({ metaKey: true, key: "o", code: "KeyO" }, true), false);
  assert.equal(startsNew({ metaKey: true, altKey: true }, true), false);
});

void test("the agent picker's chords take Shift, and a chord without it is not theirs", () => {
  const m = { metaKey: true, shiftKey: true, key: "m", code: "KeyM" };
  const e = { metaKey: true, shiftKey: true, key: "e", code: "KeyE" };
  assert.equal(pressedChord(press(m), true, AGENT_PICKER), true);
  assert.equal(pressedChord(press(e), true, EFFORT), true);
  assert.equal(pressedChord(press({ ...m, key: "M" }), true, AGENT_PICKER), true);
  assert.equal(pressedChord(press({ ...m, shiftKey: false }), true, AGENT_PICKER), false);
  assert.equal(pressedChord(press(e), true, AGENT_PICKER), false);
  assert.equal(pressedChord(press(m), true, EFFORT), false);
});

void test("a chord is the same key on an Arabic layout, by the key's place", () => {
  assert.equal(startsNew({ metaKey: true, key: "ى" }, true), true);
  assert.equal(
    pressedChord(
      press({ metaKey: true, shiftKey: true, key: "ة", code: "KeyM" }),
      true,
      AGENT_PICKER,
    ),
    true,
  );
  // A Latin letter is the key it types, wherever it lies, as in T3 Code's resolveEventKeys.
  assert.equal(startsNew({ metaKey: true, key: "b", code: "KeyN" }, true), false);
});

void test("a key held down, or one an input method takes, starts nothing", () => {
  const event = { repeat: false, isComposing: false, keyCode: 78 };
  assert.equal(heldOrComposing(event), false);
  assert.equal(heldOrComposing({ ...event, repeat: true }), true);
  assert.equal(heldOrComposing({ ...event, isComposing: true }), true);
  assert.equal(heldOrComposing({ ...event, keyCode: 229 }), true);
});

const LTR = "\u2066";
const END = "\u2069";
const words = { ctrl: "Ctrl", shift: "Shift" };

void test("a chord's label is T3 Code's: ⇧⌘M on a Mac and Ctrl+Shift+M elsewhere, kept left to right", () => {
  assert.equal(chordLabel(NEW_APPLICATION, true, words), `${LTR}⌘N${END}`);
  assert.equal(chordLabel(AGENT_PICKER, true, words), `${LTR}⇧⌘M${END}`);
  assert.equal(chordLabel(NEW_APPLICATION, false, words), `${LTR}Ctrl+N${END}`);
  assert.equal(chordLabel(EFFORT, false, words), `${LTR}Ctrl+Shift+E${END}`);
});
