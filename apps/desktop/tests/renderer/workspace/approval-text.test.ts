// What an agent asks to run, as its card shows it: nothing it holds is unseen (ARCHITECTURE §3.3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { plainName, shownText } from "../../../src/renderer/workspace/approval-text.ts";

const WIDE = { head: 100, tail: 50, runs: 10 };
const partsOf = (text: string, oneLine = false) => shownText(text, WIDE, oneLine).parts;

void test("a character that draws as nothing, or turns the text beside it, shows by name", () => {
  assert.deepEqual(partsOf("rm \u202Etxt.exe"), [
    { text: "rm " },
    { text: "U+202E", named: true },
    { text: "txt.exe" },
  ]);
  assert.deepEqual(partsOf("a\u200B\u001B[8m\r\u{E0041}"), [
    { text: "a" },
    { text: "U+200B \\e", named: true },
    { text: "[8m" },
    { text: "\\r U+E0041", named: true },
  ]);
});

void test("lines and tabs of a command lay out, and those of a path or name show by name", () => {
  const text = "/run/a\n\tb";
  assert.deepEqual(partsOf(text), [{ text }]);
  assert.deepEqual(partsOf(text, true), [
    { text: "/run/a" },
    { text: "\\n \\t", named: true },
    { text: "b" },
  ]);
});

void test("an emoji keeps the joiners that make it, and a joiner between letters shows", () => {
  const emoji = "\u{1F469}\u200D\u{1F4BB} 1\uFE0F\u20E3";
  assert.deepEqual(partsOf(emoji), [{ text: emoji }]);
  assert.deepEqual(partsOf("a\u200Db"), [
    { text: "a" },
    { text: "U+200D", named: true },
    { text: "b" },
  ]);
});

void test("a long text is cut in the middle, says by how much, and always shows its end", () => {
  const text = `${"a".repeat(300)}; rm notes`;
  const { parts, tail, hidden } = shownText(text, WIDE);
  assert.deepEqual(parts, [{ text: "a".repeat(100) }]);
  assert.deepEqual(tail, [{ text: text.slice(-50) }]);
  assert.equal(hidden, text.length - 150);
  assert.deepEqual(shownText("a".repeat(150), WIDE), {
    parts: [{ text: "a".repeat(150) }],
    tail: [],
    hidden: 0,
  });
});

void test("a cut never splits a character", () => {
  const face = "\u{1F600}";
  const { parts, tail, hidden } = shownText(`a${face.repeat(200)}`, WIDE);
  assert.deepEqual(parts, [{ text: `a${face.repeat(49)}` }]);
  assert.deepEqual(tail, [{ text: face.repeat(25) }]);
  assert.equal(hidden, 401 - 99 - 50);
});

void test("a text of more named characters than a card can draw is cut at the last it shows", () => {
  const text = "a\u200B".repeat(40);
  const { parts, tail, hidden } = shownText(text, WIDE);
  assert.equal(parts.filter((part) => part.named).length, 10);
  assert.equal(hidden, 80 - 21 - 50);
  assert.equal(tail.filter((part) => part.named).length, 25);
});

void test("a server's name in a sentence is one short line with nothing unseen", () => {
  assert.equal(plainName("notes\u202E\n"), "notesU+202E \\n");
  assert.equal(plainName("n".repeat(80)), `${"n".repeat(60)}…`);
});
