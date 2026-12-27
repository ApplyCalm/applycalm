// The last few texts of a page are worked out once each, and a remembered answer is the one a fresh
// search gives, as the guard decides by it (last-few.ts). Made-up forms only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type ElementLine, elementLinesOf } from "../src/elements.ts";
import { isPersonsField } from "../src/guard/odd.ts";

/** A page whose field has the same line, ref and name on each, under words of its own. */
const pageOf = (over: string, name = "Number") =>
  [
    "- generic [ref=e1]:",
    `  - paragraph [ref=e2]: ${over}`,
    "  - generic [ref=e3]:",
    `    - generic [ref=e4]: ${name}`,
    `    - textbox "${name}" [ref=e5]`,
  ].join("\n");

/** What a search that remembers nothing gives, as one with list buttons, here none, never does. */
const fresh = (tree: string) => elementLinesOf(tree, new Map());
const isTheirs = (lines: readonly ElementLine[]) =>
  lines.some(({ ref, seen }) => ref === "e5" && isPersonsField(seen));

// Pages that differ in one thing alone, which decides whether the field is the person's.
const PAGES = [
  { tree: pageOf("Passport"), theirs: true },
  { tree: pageOf("Your team"), theirs: false },
  { tree: pageOf("Passport", "City"), theirs: false },
  { tree: pageOf("Identity card"), theirs: true },
  { tree: pageOf("Your team", "Passport number"), theirs: true },
  { tree: pageOf("Your last job"), theirs: false },
] as const;

void test("a text read again is worked out once, until four others came after it", () => {
  const [first, second, third, fourth, fifth] = PAGES.map(({ tree }) => tree);
  assert.ok(first !== undefined && fifth !== undefined);
  const before = elementLinesOf(first);
  for (const tree of [second, third, fourth]) elementLinesOf(tree ?? "");
  assert.equal(elementLinesOf(first), before);
  elementLinesOf(fifth);
  const anew = elementLinesOf(first);
  assert.notEqual(anew, before);
  assert.deepEqual(anew, before);
});

void test("each page gets the answer a fresh search gives it, whichever pages came before", () => {
  // Every page after every other, then again while remembered, and past the four that are.
  for (const one of PAGES)
    for (const other of PAGES)
      for (const { tree, theirs } of [one, other, one, other, ...PAGES, one]) {
        const lines = elementLinesOf(tree);
        assert.deepEqual(lines, fresh(tree));
        assert.equal(isTheirs(lines), theirs, tree);
      }
});

void test("a text read with the buttons that open a list is worked out for those buttons", () => {
  const tree = '- button "Choose" [ref=e1]';
  const nameOf = (lists?: ReadonlyMap<string, string>) => elementLinesOf(tree, lists)[0]?.seen.name;
  assert.equal(nameOf(), "Choose");
  assert.equal(nameOf(new Map([["e1", "Passport number"]])), "Passport number");
  assert.equal(nameOf(new Map([["e1", "Country"]])), "Country");
  assert.equal(nameOf(), "Choose");
});
