// What the message box may send. Enter sends as the button does, so a box whose button is off
// sends nothing on Enter either.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  asksOther,
  buttonsOf,
  enterAsksOther,
  enterDoes,
  enterInField,
  needsMod,
  offReasonOf,
  sendStateOf,
  slipped,
  writtenIn,
} from "../../../src/renderer/workspace/composer-send.ts";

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

// T3 Code's rule (ComposerPrimaryActions.tsx): Stop stands alone while the agent works and
// nothing is written, and what is written takes its place with the button that sends it.
void test("while the agent works, Stop shows until something is written, then Queue does", () => {
  const working = { working: true, phase: undefined };
  assert.deepEqual(buttonsOf({ ...working, written: false }), { submit: undefined, stop: "on" });
  assert.deepEqual(buttonsOf({ ...working, written: true }), { submit: "queue", stop: undefined });
});

void test("while the turn at work takes words, the button sends into it, and only then", () => {
  const steers = { steers: true, phase: undefined };
  assert.deepEqual(buttonsOf({ ...steers, working: true, written: true }), {
    submit: "steer",
    stop: undefined,
  });
  assert.equal(buttonsOf({ ...steers, working: true, written: false }).stop, "on");
  assert.equal(buttonsOf({ ...steers, working: false, written: true }).submit, "send");
  // The words of a queued message are changed, whatever takes them.
  const editing = { ...steers, working: true, written: true, editing: true };
  assert.equal(buttonsOf(editing).submit, "update");
});

void test("a message that names a model asks a helper, whether or not the agent works", () => {
  const asks = { asks: true, steers: true, written: true };
  assert.equal(buttonsOf({ ...asks, working: false, phase: undefined }).submit, "ask");
  // The words go to a helper, so nothing but Stop stops the agent at work.
  assert.deepEqual(buttonsOf({ ...asks, working: true, phase: undefined }), {
    submit: "ask",
    stop: "on",
  });
  assert.equal(buttonsOf({ ...asks, working: true, phase: "pending" }).stop, "off");
  assert.equal(buttonsOf({ ...asks, working: true, written: false, phase: undefined }).stop, "on");
});

void test("Cmd on a Mac, and Ctrl elsewhere, asks for the other way a message goes", () => {
  const cmd = { metaKey: true, ctrlKey: false };
  const ctrl = { metaKey: false, ctrlKey: true };
  assert.deepEqual(
    [asksOther(cmd, true), asksOther(ctrl, true), asksOther(cmd, false), asksOther(ctrl, false)],
    [true, false, false, true],
  );
});

void test("with no agent at work, the box shows Send alone", () => {
  const idle = { working: false, phase: undefined };
  assert.deepEqual(buttonsOf({ ...idle, written: false }), { submit: "send", stop: undefined });
  assert.deepEqual(buttonsOf({ ...idle, written: true }), { submit: "send", stop: undefined });
});

void test("a change to a queued message has a button of its own, whether or not the agent works", () => {
  const editing = { phase: undefined, editing: true };
  const update = { submit: "update", stop: undefined };
  assert.deepEqual(buttonsOf({ ...editing, working: true, written: true }), update);
  assert.deepEqual(buttonsOf({ ...editing, working: false, written: false }), update);
  // An empty box while the agent works still gives Stop.
  const empty = { submit: undefined, stop: "on" };
  assert.deepEqual(buttonsOf({ ...editing, working: true, written: false }), empty);
});

void test("a pressed Stop stays, off, beside what is written until the run ends", () => {
  const pending = { working: true, phase: "pending" } as const;
  assert.deepEqual(buttonsOf({ ...pending, written: false }), { submit: undefined, stop: "off" });
  assert.deepEqual(buttonsOf({ ...pending, written: true }), { submit: "queue", stop: "off" });
});

void test("a Stop pressed before the person came back to the application is off until Force stop has its place", () => {
  const stopping = { working: true, phase: undefined, stopping: true } as const;
  assert.deepEqual(buttonsOf({ ...stopping, written: false }), { submit: undefined, stop: "off" });
  assert.deepEqual(buttonsOf({ ...stopping, written: true }), { submit: "queue", stop: "off" });
  assert.equal(buttonsOf({ ...stopping, phase: "timedOut", written: false }).stop, "on");
  assert.equal(buttonsOf({ ...stopping, working: false, written: true }).stop, undefined);
});

void test("a Stop that timed out can be pressed again, beside what is written too", () => {
  const late = { working: true, phase: "timedOut" } as const;
  // A clicked stop whose run has ended leaves the box as any end does.
  const landed = { working: false, phase: "landed", written: true } as const;
  assert.deepEqual(buttonsOf(landed), { submit: "send", stop: undefined });
  assert.deepEqual(buttonsOf({ ...late, written: false }), { submit: undefined, stop: "on" });
  assert.deepEqual(buttonsOf({ ...late, written: true }), { submit: "queue", stop: "on" });
});

void test("Force stop stands where Stop was, beside what is written too, until the run ends", () => {
  const stuck = { working: true, ignoresStop: true, phase: undefined } as const;
  assert.equal(buttonsOf({ ...stuck, stopping: true, written: false }).stop, "on");
  assert.deepEqual(buttonsOf({ ...stuck, written: false }), { submit: undefined, stop: "on" });
  assert.deepEqual(buttonsOf({ ...stuck, written: true }), { submit: "queue", stop: "on" });
  const pressed = { ...stuck, phase: "pending" } as const;
  assert.deepEqual(buttonsOf({ ...pressed, written: true }), { submit: "queue", stop: "off" });
});

void test("a box that sends holds something once it has words or a picture", () => {
  assert.equal(writtenIn({ sends: true, pictured: false }, " Lead with it "), true);
  assert.equal(writtenIn({ sends: true, pictured: true }, ""), true);
  assert.equal(writtenIn({ sends: true, pictured: false }, "  \n"), false);
  assert.equal(writtenIn({ sends: true, pictured: false, pointed: true }, ""), true);
});

void test("a drawn box, which sends nothing, keeps Stop whatever is written in it", () => {
  assert.equal(writtenIn({ sends: false, pictured: false }, LINE), false);
});

const BOX = { off: undefined, busy: false, reading: false, pictured: false, max: 20 };

void test("Send waits for a locked PDF, once every file is read", () => {
  const locked = { ...BOX, locked: true };
  assert.equal(offReasonOf(locked, LINE), "locked");
  assert.equal(offReasonOf({ ...locked, interrupted: true }, LINE), "interrupted");
  assert.equal(offReasonOf({ ...locked, off: "unavailable" }, LINE), "unavailable");
});

void test("Send waits while the draft holds more files than an application takes", () => {
  const past = { ...BOX, pastRoom: true };
  assert.equal(offReasonOf(past, LINE), "room");
  assert.equal(offReasonOf({ ...past, locked: true }, LINE), "locked");
});

void test("a message to a helper says that it takes no files, before what a file waits for", () => {
  const filed = { ...BOX, askFiles: true, reading: true, locked: true };
  assert.equal(offReasonOf(filed, LINE), "askFiles");
  assert.equal(offReasonOf({ ...filed, busy: true }, LINE), "sending");
});

void test("a message to a helper says that it is told of no field", () => {
  const pointed = { ...BOX, askFields: true, pointed: true };
  assert.equal(offReasonOf(pointed, LINE), "askFields");
  assert.equal(offReasonOf(pointed, ""), "askFields");
  assert.equal(offReasonOf({ ...pointed, askFiles: true }, LINE), "askFiles");
});

void test("a message to a helper says that it is told of nothing the message mentions", () => {
  const named = { ...BOX, askMentions: true, pointed: true };
  assert.equal(offReasonOf(named, LINE), "askMentions");
  assert.equal(offReasonOf({ ...named, askFields: true }, LINE), "askFields");
});

void test("a message about a field asks what is wrong, before what its files are for", () => {
  const pointed = { ...BOX, pointed: true };
  assert.equal(offReasonOf(pointed, " "), "wrong");
  assert.equal(offReasonOf({ ...pointed, pictured: true }, ""), "wrong");
  assert.equal(offReasonOf({ ...BOX, pictured: true }, ""), "words");
  assert.equal(offReasonOf(pointed, "Should say Berlin"), undefined);
});

void test("Send explains an interrupted attachment even when the message has words", () => {
  const interrupted = { ...BOX, interrupted: true };
  assert.equal(offReasonOf(interrupted, LINE), "interrupted");
  assert.equal(offReasonOf({ ...interrupted, reading: true }, LINE), "reading");
});

void test("an off Send says why: not loaded, a message on its way, a picture being read", () => {
  assert.equal(offReasonOf({ ...BOX, off: "loading", busy: true, reading: true }, LINE), "loading");
  assert.equal(offReasonOf({ ...BOX, off: "unavailable", reading: true }, LINE), "unavailable");
  assert.equal(offReasonOf({ ...BOX, busy: true, reading: true }, ""), "sending");
  assert.equal(offReasonOf({ ...BOX, reading: true }, ""), "reading");
});

void test("an off Send says a message is too long, counted without the space around it", () => {
  assert.equal(offReasonOf(BOX, "a".repeat(21)), "long");
  assert.equal(offReasonOf(BOX, ` ${"a".repeat(20)} `), undefined);
  assert.equal(offReasonOf({ ...BOX, max: undefined }, "a".repeat(21)), undefined);
});

void test("an off Send says pictures need words, and an empty box gives no reason", () => {
  assert.equal(offReasonOf({ ...BOX, pictured: true }, "  "), "words");
  assert.equal(offReasonOf({ ...BOX, pictured: true }, "Read this"), undefined);
  assert.equal(offReasonOf(BOX, ""), undefined);
});

const ENTER = {
  key: "Enter",
  shiftKey: false,
  altKey: false,
  metaKey: false,
  ctrlKey: false,
  repeat: false,
  isComposing: false,
  keyCode: 13,
};

/** What a press does on a Mac, where Settings shows Cmd. */
const does = (press: typeof ENTER, sendKey: Parameters<typeof enterDoes>[1], text: string) =>
  enterDoes(press, sendKey, text, true);

// T3 Code's rule (composer-logic.ts, composerSubmissionIntentForKey), which the council asked for.
// The rule reads no Ctrl and no Cmd, so Enter with either sends, as it does in T3 Code.
void test("Enter sends, and any other key is left to the field", () => {
  assert.equal(does(ENTER, "enter", LINE), "send");
  assert.equal(does({ ...ENTER, key: "a", keyCode: 65 }, "enter", LINE), "leave");
});

void test("Enter with Shift or Alt is left to the field", () => {
  assert.equal(does({ ...ENTER, shiftKey: true }, "enter", LINE), "leave");
  assert.equal(does({ ...ENTER, altKey: true }, "enter", LINE), "leave");
});

void test("an Enter that belongs to an input method is left to it", () => {
  assert.equal(does({ ...ENTER, isComposing: true }, "enter", LINE), "leave");
  // Chromium reports the Enter that picks a candidate with key code 229 and isComposing false.
  assert.equal(does({ ...ENTER, keyCode: 229 }, "enter", LINE), "leave");
});

void test("a held Enter sends once and writes no line after it", () => {
  assert.equal(does({ ...ENTER, repeat: true }, "enter", LINE), "nothing");
});

// T3 Code's Send messages with (settings.ts, sendShortcut; composerRequiresModifier).
const WITH_MOD = { ...ENTER, metaKey: true };

void test("where Cmd or Ctrl sends always, Enter alone writes a line", () => {
  assert.equal(does(ENTER, "modEnter", "One line"), "leave");
  assert.equal(does({ ...ENTER, repeat: true }, "modEnter", "One line"), "leave");
  assert.equal(does(WITH_MOD, "modEnter", "One line"), "send");
  assert.equal(does({ ...WITH_MOD, repeat: true }, "modEnter", "One line"), "nothing");
  assert.equal(does({ ...WITH_MOD, isComposing: true }, "modEnter", "One line"), "leave");
});

void test("only the key Settings shows sends: Cmd on a Mac, and Ctrl elsewhere", () => {
  const withCtrl = { ...ENTER, ctrlKey: true };
  assert.equal(enterDoes(withCtrl, "modEnter", "One line", true), "leave");
  assert.equal(enterDoes(withCtrl, "modEnterForLines", "One line\nand another", true), "leave");
  assert.equal(enterDoes({ ...WITH_MOD, ctrlKey: true }, "modEnter", "One line", true), "leave");
  assert.equal(enterDoes(withCtrl, "modEnter", "One line", false), "send");
  assert.equal(enterDoes(WITH_MOD, "modEnter", "One line", false), "leave");
});

// T3 Code's rule (keybindings.ts, resolveShortcutForComposerModifier): the shortcut takes Shift too
// where `mod` with Enter is what sends.
void test("Cmd or Ctrl with Enter asks for the other way, with Shift where that key sends", () => {
  const lines = "One line\nand another";
  assert.deepEqual([needsMod("enter", lines), needsMod("modEnter", LINE)], [false, true]);
  const byLines = [LINE, lines].map((text) => needsMod("modEnterForLines", text));
  assert.deepEqual(byLines, [false, true]);
  const withShift = { ...WITH_MOD, shiftKey: true };
  const asks = (press: typeof ENTER, needs: boolean) => enterAsksOther(press, needs, true);
  assert.deepEqual([asks(WITH_MOD, false), asks(withShift, false)], [true, false]);
  assert.deepEqual([asks(WITH_MOD, true), asks(withShift, true)], [false, true]);
  assert.deepEqual([asks(ENTER, false), asks({ ...ENTER, shiftKey: true }, true)], [false, false]);
  assert.equal(enterAsksOther({ ...ENTER, ctrlKey: true }, false, false), true);
});

void test("while the agent works, Shift with the key that sends queues, and no turn needs to take words", () => {
  const withShift = { ...WITH_MOD, shiftKey: true };
  const field = { sendKey: "modEnter", text: LINE, working: true } as const;
  assert.deepEqual(enterInField(withShift, field, true), { does: "send", other: true });
  assert.deepEqual(enterInField(WITH_MOD, field, true), { does: "send", other: false });
  const idle = enterInField(withShift, { ...field, working: false }, true);
  assert.deepEqual(idle, { does: "leave", other: false });
});

void test("with no agent at work, the key that would queue sends and goes on, where a box can go on", () => {
  const idle = { text: LINE, working: false, goesOn: true } as const;
  const goes = { does: "send", other: true };
  const stays = { does: "send", other: false };
  assert.deepEqual(enterInField(WITH_MOD, { ...idle, sendKey: "enter" }, true), goes);
  assert.deepEqual(enterInField(ENTER, { ...idle, sendKey: "enter" }, true), stays);
  const withShift = { ...WITH_MOD, shiftKey: true };
  assert.deepEqual(enterInField(withShift, { ...idle, sendKey: "modEnter" }, true), goes);
  assert.deepEqual(enterInField(WITH_MOD, { ...idle, sendKey: "modEnter" }, true), stays);
});

void test("where it sends messages of several lines, Enter still sends a message of one", () => {
  assert.equal(does(ENTER, "modEnterForLines", "One line"), "send");
  assert.equal(does(ENTER, "modEnterForLines", "One line\nand another"), "leave");
  assert.equal(does(WITH_MOD, "modEnterForLines", "One line\nand another"), "send");
});

void test("Enter with Cmd or Ctrl sends whatever was chosen, as before", () => {
  assert.equal(does(WITH_MOD, "enter", "One line\nand another"), "send");
});

void test("the second press of a double press that began on the send or queue button is no Stop", () => {
  assert.equal(slipped(2, "submit"), true);
  assert.equal(slipped(3, "submit"), true);
});

void test("a press of its own on Stop counts, by the pointer or by a key, and so does a double press on Stop", () => {
  assert.equal(slipped(1, "submit"), false);
  assert.equal(slipped(0, "submit"), false);
  assert.equal(slipped(1, undefined), false);
  assert.equal(slipped(2, "stop"), false);
  assert.equal(slipped(2, undefined), false);
});

void test("of quick presses, Force stop takes the first alone, as Stop was in its place", () => {
  assert.equal(slipped(2, "stop", true), true);
  assert.equal(slipped(2, undefined, true), true);
  assert.equal(slipped(1, "stop", true), false);
  assert.equal(slipped(0, undefined, true), false);
});
