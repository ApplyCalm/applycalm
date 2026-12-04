import assert from "node:assert/strict";
import { test } from "node:test";
import { gapFaults, siblingFaults } from "./design.ts";
import { block, page, rows, tabs } from "./design-fixtures.ts";

void test("a line that sets the end row apart from the rest is no line the others lost", () => {
  const aboveLast = rows([
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 0],
  ]);
  assert.deepEqual(siblingFaults([page, ...aboveLast]), []);
  const atopLast = rows([
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [1, 0, 0, 0],
  ]);
  assert.deepEqual(siblingFaults([page, ...atopLast]), []);
});

/** Rows of one parent stacked 40 px apart, each with its kind and with a bottom border or none. */
const listOf = (rowsOf: readonly (readonly [string, number])[]) => [
  page,
  ...rowsOf.map(([kind, bottom], at) =>
    block(0, 16, 40 * at, { kind, borders: [0, 0, bottom, 0] }),
  ),
];

void test("a row of a list with no parts of its own is still a row of that list", () => {
  const list = listOf([
    ["li|||SPAN", 1],
    ["li|||SPAN", 1],
    ["li|||", 1],
    ["li|||SPAN", 0],
    ["li|||SPAN", 1],
  ]);
  assert.deepEqual(siblingFaults(list), [
    `div "16,120" has no bottom border, where 4 of its 5 siblings have one`,
  ]);
});

void test("rows that share a part are one list, whatever other parts each adds", () => {
  const list = listOf([
    ["div|||SPAN", 1],
    ["div|||SPAN,BDI", 1],
    ["div|||SPAN,IMG", 0],
    ["div|||SPAN", 1],
  ]);
  assert.deepEqual(siblingFaults(list), [
    `div "16,80" has no bottom border, where 3 of its 4 siblings have one`,
  ]);
  // Rows of one kind after rows of another share no part with them all, so they are two lists.
  const two = listOf([
    ["div|||SPAN", 1],
    ["div|||SPAN,BDI", 1],
    ["div|||BDI", 0],
    ["div|||BDI", 0],
  ]);
  assert.deepEqual(siblingFaults(two), []);
});

void test("the end card of a stack framed on every side keeps its frame", () => {
  const cards = rows([
    [1, 1, 1, 1],
    [1, 1, 1, 1],
    [1, 1, 0, 1],
  ]);
  assert.deepEqual(siblingFaults([page, ...cards]), [
    `div "16,80" has no bottom border, where 2 of its 3 siblings have one`,
  ]);
});

void test("in tabs that wrap onto two lines, the end tab of each line may drop the line", () => {
  const two = tabs([
    [0, 1, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 0, 0],
  ]).map((one, at) => (at > 3 ? { ...one, box: { ...one.box, x: one.box.x - 300, y: 30 } } : one));
  assert.deepEqual(siblingFaults(two), []);
});

void test("a stripe beside some rows of a stack marks those rows, and no row lost it", () => {
  // As the CV's changed lines are marked at their start, and a line left as it was is not.
  const marked = rows([
    [0, 0, 0, 2],
    [0, 0, 0, 2],
    [0, 0, 0, 0],
  ]);
  assert.deepEqual(siblingFaults([page, ...marked]), []);
});

void test("a line under the first row only is a line the middle rows lost, whichever row draws it", () => {
  const lost = [
    `div "16,40" has no bottom border, where 1 of its 4 siblings have one`,
    `div "16,80" has no bottom border, where 1 of its 4 siblings have one`,
  ];
  const under = rows([
    [0, 0, 1, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  assert.deepEqual(siblingFaults([page, ...under]), lost);
  const atop = rows([
    [0, 0, 0, 0],
    [1, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  assert.deepEqual(siblingFaults([page, ...atop]), [
    `div "16,80" has no top border, where 1 of its 4 siblings have one`,
    `div "16,120" has no top border, where 1 of its 4 siblings have one`,
  ]);
});

void test("blocks that each add a part of their own to the one they share are no list", () => {
  const panel = listOf([
    ["div|||H2,BUTTON", 1],
    ["div|||BUTTON", 0],
    ["div|||P,BUTTON", 0],
  ]);
  const uneven = panel.map((one, at) => (at === 3 ? { ...one, box: { ...one.box, y: 100 } } : one));
  assert.deepEqual(siblingFaults(uneven), []);
  assert.deepEqual(gapFaults(uneven), []);
});
