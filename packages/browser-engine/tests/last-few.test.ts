// One read or act of a tab works out the last few texts once each, and a remembered answer is the one
// a fresh search gives, as the guard decides by it. Nothing is kept once it is over (last-few.ts).
// Made-up forms only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { test } from "node:test";
import { takingTurns } from "../src/aside.ts";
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

/** Runs `step` as one read or act of a tab, with the work of the app between its parts. */
const inTurn = takingTurns();
const TYPED = '- textbox "Passport number" [ref=e5]: X1234567';
const isKept = () => elementLinesOf(TYPED) === elementLinesOf(TYPED);

void test("a turn keeps the four texts read last, each worked out once", () =>
  inTurn(async () => {
    const [first = "", ...others] = PAGES.map(({ tree }) => tree);
    const four = [first, ...others.slice(0, 3)];
    const fifth = others[3] ?? "";
    const before = four.map((tree) => elementLinesOf(tree));
    await Promise.resolve();
    // The first is read again last here, so the second is the one read longest ago.
    for (const at of [1, 2, 3, 0]) assert.equal(elementLinesOf(four[at] ?? ""), before[at]);
    elementLinesOf(fifth);
    for (const at of [2, 3, 0]) assert.equal(elementLinesOf(four[at] ?? ""), before[at]);
    const anew = elementLinesOf(four[1] ?? "");
    assert.notEqual(anew, before[1]);
    assert.deepEqual(anew, before[1]);
  }));

void test("each page gets the answer a fresh search gives it, whichever pages came before", () =>
  inTurn(async () => {
    // Every page after every other, then again while remembered, and past the four that are.
    for (const one of PAGES)
      for (const other of PAGES)
        for (const { tree, theirs } of [one, other, one, other, ...PAGES, one]) {
          const lines = elementLinesOf(tree);
          await Promise.resolve();
          assert.deepEqual(lines, fresh(tree));
          assert.equal(isTheirs(lines), theirs, tree);
        }
  }));

void test("nothing is kept once a turn is over, also when it threw or left work running", async () => {
  const boom = new Error("The page went");
  for (const throws of [false, true]) {
    let during: unknown;
    let later: (<A>(work: () => A) => A) | undefined;
    const turn = inTurn(async () => {
      during = elementLinesOf(TYPED);
      assert.equal(elementLinesOf(TYPED), during);
      // Work the turn started, as a read that ran out of time, goes on in its place after it.
      later = AsyncLocalStorage.snapshot();
      await Promise.resolve();
      if (throws) throw boom;
    });
    if (throws) await assert.rejects(turn, boom);
    else await turn;
    assert.ok(later !== undefined);
    for (const look of [later, <A>(work: () => A) => work()]) {
      assert.notEqual(
        look(() => elementLinesOf(TYPED)),
        during,
      );
      assert.equal(look(isKept), false);
    }
    await inTurn(async () => assert.notEqual(elementLinesOf(TYPED), during));
  }
});

void test("two tabs in work at once keep nothing for each other", async () => {
  const both = Promise.withResolvers<undefined>();
  const first = takingTurns()(async () => {
    const lines = elementLinesOf(TYPED);
    await both.promise;
    return [lines, elementLinesOf(TYPED)];
  });
  const second = await takingTurns()(async () => elementLinesOf(TYPED));
  both.resolve(undefined);
  const [before, after] = await first;
  assert.equal(after, before);
  assert.notEqual(second, before);
});

void test("a text a turn keeps is still worked out for the buttons that open a list", () =>
  inTurn(async () => {
    const tree = '- button "Choose" [ref=e1]';
    const nameOf = (lists?: ReadonlyMap<string, string>) =>
      elementLinesOf(tree, lists)[0]?.seen.name;
    const plain = elementLinesOf(tree);
    assert.equal(nameOf(), "Choose");
    assert.equal(nameOf(new Map([["e1", "Passport number"]])), "Passport number");
    assert.equal(nameOf(new Map([["e1", "Country"]])), "Country");
    assert.equal(elementLinesOf(tree), plain);
  }));
