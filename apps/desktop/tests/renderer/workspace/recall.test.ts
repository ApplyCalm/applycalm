// Up and Down in the message box bring back what the person sent, by T3 Code's rules
// (composerPromptHistory.ts and composerCommandKey.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Recalled,
  recallKey,
  sentWords,
  step,
} from "../../../src/renderer/workspace/recall.ts";

const at = (minute: number) => `2026-12-24T10:0${minute}:00.000Z`;
const SENT = sentWords([
  { text: "Lead with the maps.", sentAt: at(1) },
  { text: "Keep it short. ", sentAt: at(2) },
  { text: "Keep it short.", sentAt: at(3) },
  { text: "  ", sentAt: at(4) },
  { text: "In March.\nOr April.", sentAt: at(5) },
]);

/** The box after each of `ways`, from the text it holds and what was recalled into it. */
function walk(text: string, ways: readonly ("back" | "forward")[], from?: Recalled) {
  let [now, recalled] = [text, from];
  const seen: (string | undefined)[] = [];
  for (const way of ways) {
    const next = step(SENT, { text: now, recalled }, way);
    seen.push(next?.text);
    if (next !== undefined) [now, recalled] = [next.text, next.recalled];
  }
  return { seen, now, recalled };
}

void test("one message sent twice in a row counts once, and one with no words not at all", () => {
  assert.deepEqual(
    SENT.map(({ text }) => text),
    ["Lead with the maps.", "Keep it short.", "In March.\nOr April."],
  );
  assert.deepEqual(sentWords([]), []);
});

void test("what another agent wrote never comes back as words of the person", () => {
  const mine = { text: "Keep it short.", sentAt: at(1) };
  const theirs = { text: "The notice period is two months.", sentAt: at(2), by: 4 };
  const sent = sentWords([mine, theirs, { ...theirs, by: 0 }]);
  assert.deepEqual(
    sent.map(({ text }) => text),
    [mine.text],
  );
});

void test("Up goes back a message at a time and stops at the first, and Down comes forward to an empty box", () => {
  const back = walk("", ["back", "back", "back", "back"]);
  assert.deepEqual(back.seen, [
    "In March.\nOr April.",
    "Keep it short.",
    "Lead with the maps.",
    undefined,
  ]);
  const forward = walk(back.now, ["forward", "forward", "forward", "forward"], back.recalled);
  assert.deepEqual(forward.seen, ["Keep it short.", "In March.\nOr April.", "", undefined]);
});

void test("what the person typed is never replaced, nor a recalled message they changed", () => {
  assert.equal(step(SENT, { text: "Half a", recalled: undefined }, "back"), undefined);
  assert.equal(step(SENT, { text: " ", recalled: undefined }, "back"), undefined);
  assert.equal(step(SENT, { text: "", recalled: undefined }, "forward"), undefined);
  const { recalled } = walk("", ["back"]);
  const changed = { text: "In March.\nOr May.", recalled };
  assert.equal(step(SENT, changed, "back"), undefined);
  assert.equal(step(SENT, changed, "forward"), undefined);
});

void test("a message sent meanwhile keeps the place, and so do words changed in the queue", () => {
  const { recalled, now } = walk("", ["back", "back"]);
  const more = [...SENT, ...sentWords([{ text: "Thanks.", sentAt: at(6) }])];
  assert.equal(step(more, { text: now, recalled }, "back")?.text, "Lead with the maps.");
  const gone = SENT.filter(({ text }) => text !== now);
  assert.equal(step(gone, { text: now, recalled }, "back"), undefined);
});

void test("only Up and Down alone recall, and never while an input method composes", () => {
  const press = {
    key: "ArrowUp",
    shiftKey: false,
    altKey: false,
    metaKey: false,
    ctrlKey: false,
    isComposing: false,
    keyCode: 38,
  };
  assert.equal(recallKey(press), "back");
  assert.equal(recallKey({ ...press, key: "ArrowDown", keyCode: 40 }), "forward");
  assert.equal(recallKey({ ...press, key: "ArrowLeft" }), undefined);
  for (const held of ["shiftKey", "altKey", "metaKey", "ctrlKey", "isComposing"])
    assert.equal(recallKey({ ...press, [held]: true }), undefined);
  assert.equal(recallKey({ ...press, keyCode: 229 }), undefined);
});
