import assert from "node:assert/strict";
import { test } from "node:test";
import { type Piece, wordDiff } from "../src/diff.ts";

const side = (pieces: readonly Piece[], drop: Piece["kind"]) =>
  pieces
    .filter((piece) => piece.kind !== drop)
    .map((piece) => piece.text)
    .join("");

const roundTrips = (before: string, after: string) => {
  const pieces = wordDiff(before, after);
  assert.equal(side(pieces, "added"), before);
  assert.equal(side(pieces, "removed"), after);
  return pieces;
};

void test("a changed word shows as removed, then added, between the words both keep", () => {
  assert.deepEqual(roundTrips("Cut load time by half.", "Cut load time by 60%."), [
    { kind: "same", text: "Cut load time by " },
    { kind: "removed", text: "half." },
    { kind: "added", text: "60%." },
  ]);
});

void test("words added at the start and the end show apart from the rest", () => {
  assert.deepEqual(roundTrips("booking tools", "fast booking tools in React"), [
    { kind: "added", text: "fast " },
    { kind: "same", text: "booking tools" },
    { kind: "added", text: " in React" },
  ]);
});

void test("an Arabic line splits on its spaces as an English one does", () => {
  assert.deepEqual(roundTrips("بنيت صفحة الحجز.", "بنيت صفحة الحجز السريعة."), [
    { kind: "same", text: "بنيت صفحة " },
    { kind: "removed", text: "الحجز." },
    { kind: "added", text: "الحجز السريعة." },
  ]);
});

void test("the same line is one piece, and an empty side is all added or all removed", () => {
  assert.deepEqual(roundTrips("Ran the design system.", "Ran the design system."), [
    { kind: "same", text: "Ran the design system." },
  ]);
  assert.deepEqual(roundTrips("", "Ran it."), [{ kind: "added", text: "Ran it." }]);
  assert.deepEqual(roundTrips("Ran it.", ""), [{ kind: "removed", text: "Ran it." }]);
  assert.deepEqual(roundTrips("", ""), []);
});

void test("spaces and line breaks come back exactly as they were", () => {
  roundTrips("Led  a team\nof four.", "Led a team of five.");
});
