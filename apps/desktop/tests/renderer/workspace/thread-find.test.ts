// The words find in thread looks for, where each match lies, and which match a step goes to
// (T3 Code's threadSearch.ts and threadFind.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answers,
  asksFind,
  occurrencesOf,
  type Piece,
  placeIn,
  shownOf,
  stepIndex,
} from "../../../src/renderer/workspace/thread-find.ts";

const press = (held: Partial<Parameters<typeof asksFind>[0]>) => ({
  key: "f",
  code: "KeyF",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...held,
});

void test("a count for the words typed before is no answer to the ones there now", () => {
  assert.equal(answers({ text: "hiv" }, "hive"), false);
  assert.equal(answers({ text: "hive" }, "hive"), true);
  assert.equal(answers({ text: "hive" }, ""), false);
});

void test("the find shortcut is Cmd+F on a Mac and Ctrl+F elsewhere", () => {
  assert.equal(asksFind(press({ metaKey: true }), true), true);
  assert.equal(asksFind(press({ ctrlKey: true }), false), true);
  // Ctrl+F on a Mac moves the caret forward in a field, and stays that.
  assert.equal(asksFind(press({ ctrlKey: true }), true), false);
  assert.equal(asksFind(press({ metaKey: true }), false), false);
  assert.equal(asksFind(press({}), true), false);
  assert.equal(asksFind(press({ metaKey: true, shiftKey: true }), true), false);
  assert.equal(asksFind(press({ metaKey: true, altKey: true }), true), false);
  assert.equal(asksFind(press({ metaKey: true, key: "g", code: "KeyG" }), true), false);
  assert.equal(asksFind(press({ metaKey: true, ctrlKey: true }), true), false);
  assert.equal(asksFind(press({ metaKey: true, ctrlKey: true }), false), false);
});

void test("on a Latin layout the find shortcut is the key that types f, wherever it lies", () => {
  // Dvorak has u in F's place, and types f with the key in Y's place (T3 Code's resolveEventKeys).
  assert.equal(asksFind(press({ metaKey: true, key: "u", code: "KeyF" }), true), false);
  assert.equal(asksFind(press({ metaKey: true, key: "f", code: "KeyY" }), true), true);
  assert.equal(asksFind(press({ metaKey: true, key: "F", code: "KeyY" }), true), true);
  // A named key in F's place, as a layout's navigation layer has, is no letter.
  assert.equal(asksFind(press({ metaKey: true, key: "ArrowRight", code: "KeyF" }), true), false);
});

void test("the find shortcut is the same key on an Arabic keyboard", () => {
  // The key in F's place types ب on an Arabic layout.
  assert.equal(asksFind(press({ metaKey: true, key: "ب" }), true), true);
});

void test("a phrase is found whatever its case, and its matches do not overlap", () => {
  assert.deepEqual(occurrencesOf("Map work, MAP WORK and map work", "map work"), [0, 10, 23]);
  assert.deepEqual(occurrencesOf("aaaa", "aa"), [0, 2]);
  assert.deepEqual(occurrencesOf("nothing here", "map"), []);
  assert.deepEqual(occurrencesOf("", "map"), []);
  assert.deepEqual(occurrencesOf("map", ""), []);
});

void test("a typed straight quote finds a curly one, and a sigma its final form", () => {
  assert.deepEqual(occurrencesOf("Maya’s “map” work", 'maya\'s "map"'), [0]);
  // The capital sigma lowers to σ, and the word's last letter is written ς. No accent is folded.
  assert.deepEqual(occurrencesOf("ΟΔΟΣ οδος", "οδοσ"), [0, 5]);
  assert.deepEqual(occurrencesOf("οδός", "οδοσ"), []);
});

void test("a letter whose lower case is longer keeps every later match in its place", () => {
  // The lower case of İ is two characters. A match after it starts where the text has it.
  assert.deepEqual(occurrencesOf("İstanbul map", "map"), [9]);
  assert.deepEqual(occurrencesOf("İİ map", "map"), [3]);
});

void test("Arabic words are found as they are written", () => {
  assert.deepEqual(occurrencesOf("خبرة في الخرائط ثم الخرائط", "الخرائط"), [8, 19]);
});

void test("a step goes to the next match or the one before, and wraps at both ends", () => {
  assert.equal(stepIndex(0, 3, 1), 1);
  assert.equal(stepIndex(2, 3, 1), 0);
  assert.equal(stepIndex(0, 3, -1), 2);
  assert.equal(stepIndex(1, 3, -1), 0);
  assert.equal(stepIndex(0, 0, 1), 0);
  // An index past the end, left by text that went away, counts as the last match.
  assert.equal(stepIndex(7, 3, 1), 0);
  assert.equal(stepIndex(-4, 3, 1), 1);
});

/** The pieces of one run of text, each node's words as the page draws them. */
const pieces = (...values: readonly string[]): Piece[] => {
  let text = "";
  return values.map((value) => {
    const shown = shownOf(value, text === "" || text.endsWith(" "));
    const piece = { start: text.length, end: text.length + shown.text.length, at: shown.at };
    text += shown.text;
    return piece;
  });
};

void test("spaces and line breaks the page draws as one space count as one", () => {
  assert.deepEqual(shownOf("plain words", false), { text: "plain words", at: undefined });
  const wide = shownOf("two  wide\r\n   gaps", false);
  assert.equal(wide.text, "two wide gaps");
  // Each shown character keeps its place in the node's own text, and so does the end.
  assert.deepEqual([...(wide.at ?? [])], [0, 1, 2, 3, 5, 6, 7, 8, 9, 14, 15, 16, 17, 18]);
  assert.equal(shownOf("\tgap", false).text, " gap");
  // A space after a space of the text before it is not drawn, and neither is one that starts a line.
  assert.deepEqual(shownOf(" next", true), { text: "next", at: [1, 2, 3, 4, 5] });
  assert.deepEqual(shownOf("  ", true), { text: "", at: [2] });
  // A space that does not break is drawn as it is.
  assert.equal(shownOf("a\u00a0\u00a0b", false).text, "a\u00a0\u00a0b");
});

void test("a match inside one piece of text starts and ends in it", () => {
  assert.deepEqual(placeIn(pieces("the map work"), 4, 3), { first: 0, from: 4, last: 0, to: 7 });
});

void test("a match that crosses pieces starts in one and ends in another", () => {
  // "the " + "map" + " work": the phrase "map work" starts the second piece and ends the third.
  assert.deepEqual(placeIn(pieces("the ", "map", " work"), 4, 8), {
    first: 1,
    from: 0,
    last: 2,
    to: 5,
  });
  // A match that ends where a piece ends stays in that piece.
  assert.deepEqual(placeIn(pieces("the ", "map", " work"), 4, 3), {
    first: 1,
    from: 0,
    last: 1,
    to: 3,
  });
});

void test("a match after spaces drawn as one starts where the node has it", () => {
  // "a\r\nmap" shows as "a map". The match starts after both characters of the break.
  assert.deepEqual(placeIn(pieces("a\r\nmap"), 2, 3), { first: 0, from: 3, last: 0, to: 6 });
  // A match takes the whole of a gap inside it: "a  b" for "a b".
  assert.deepEqual(placeIn(pieces("x a  b\r\n\r\nc"), 2, 3), { first: 0, from: 2, last: 0, to: 6 });
  assert.deepEqual(placeIn(pieces("x a  b\r\n\r\nc"), 6, 1), {
    first: 0,
    from: 10,
    last: 0,
    to: 11,
  });
  // The gap that starts a second node is not drawn, so the match starts past it.
  assert.deepEqual(placeIn(pieces("the ", "  map"), 4, 3), { first: 1, from: 2, last: 1, to: 5 });
});

void test("a match past the text has no place", () => {
  assert.equal(placeIn(pieces("map"), 2, 5), undefined);
  assert.equal(placeIn(pieces("map"), 3, 1), undefined);
  assert.equal(placeIn([], 0, 1), undefined);
});
