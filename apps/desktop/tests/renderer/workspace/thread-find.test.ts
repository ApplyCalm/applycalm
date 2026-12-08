// The words find in thread looks for, where each match lies, and which match a step goes to
// (T3 Code's threadSearch.ts and threadFind.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  asksFind,
  occurrencesOf,
  type Piece,
  placeIn,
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
});

const pieces = (...values: readonly string[]): Piece[] => {
  let start = 0;
  return values.map((value) => {
    const shown = value.replaceAll("\r\n", " ");
    const piece = { start, end: start + shown.length, value };
    start = piece.end;
    return piece;
  });
};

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

void test("a line break of two characters counts as the one space it shows as", () => {
  // "a\r\nmap" shows as "a map". The match starts after both characters of the break.
  assert.deepEqual(placeIn(pieces("a\r\nmap"), 2, 3), { first: 0, from: 3, last: 0, to: 6 });
});

void test("a match past the text has no place", () => {
  assert.equal(placeIn(pieces("map"), 2, 5), undefined);
  assert.equal(placeIn([], 0, 1), undefined);
});
