import assert from "node:assert/strict";
import { test } from "node:test";
import { gapFaults, siblingFaults } from "./design-lists.ts";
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

void test("a line of text with a word set apart in it, as a name, is still a bare row", () => {
  const list = listOf([
    ["div|||", 1],
    ["div|||", 1],
    ["div|||BDI", 0],
    ["div|||", 1],
    ["div|||", 1],
  ]);
  assert.deepEqual(siblingFaults(list), [
    `div "16,80" has no bottom border, where 4 of its 5 siblings have one`,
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
  // As the CV's changed lines are marked at their start, and hold the change's note and switch,
  // and a line left as it was holds only its words.
  const marked = rows([
    [0, 0, 0, 2],
    [0, 0, 0, 2],
    [0, 0, 0, 0],
  ]).map((one, at) => (at < 2 ? { ...one, kind: "li|||SPAN,SPAN" } : one));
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

void test("a block with a heading is no row of the blocks after it, whatever part they share", () => {
  const panel = listOf([
    ["div|||H2,BUTTON", 1],
    ["div|||BUTTON", 0],
    ["div|||P,BUTTON", 0],
  ]);
  const uneven = panel.map((one, at) => (at === 3 ? { ...one, box: { ...one.box, y: 100 } } : one));
  assert.deepEqual(siblingFaults(uneven), []);
  assert.deepEqual(gapFaults(uneven), []);
});

void test("a line between two rows counts whichever of them draws it", () => {
  const either = rows([
    [0, 0, 1, 0],
    [0, 0, 0, 0],
    [1, 0, 1, 0],
  ]);
  assert.deepEqual(siblingFaults([page, ...either]), []);
});

void test("the chosen row hides no line a row away from it lost", () => {
  const list = rows([
    [0, 0, 1, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]).map((one, at) => (at === 1 ? { ...one, current: true } : one));
  assert.deepEqual(siblingFaults([page, ...list]), [
    `div "16,80" has no bottom border, where 1 of its 4 siblings have one`,
  ]);
});

void test("the chosen row's line counts when a row that is not chosen draws the same", () => {
  const list = rows([
    [0, 0, 1, 0],
    [0, 0, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 0],
  ]).map((one, at) => (at === 0 ? { ...one, current: true } : one));
  assert.deepEqual(siblingFaults([page, ...list]), [
    `div "16,40" has no bottom border, where 2 of its 4 siblings have one`,
  ]);
});

/** Four tabs read from the right: the first at the right end, each 100 px wide. */
const rightToLeft = (lines: readonly (readonly number[])[]) =>
  tabs(lines).map((one, at) =>
    at === 0 ? one : { ...one, rtl: true, box: { ...one.box, x: 316 - 100 * (at - 1) } },
  );

void test("in tabs read from the right, the line before the last tab is the one at its left", () => {
  const beforeLast = rightToLeft([
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 1, 0, 0],
  ]);
  assert.deepEqual(siblingFaults(beforeLast), []);
  const afterFirst = rightToLeft([
    [0, 0, 0, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  assert.deepEqual(siblingFaults(afterFirst), [
    `div "116,0" has no left border, where 1 of its 4 siblings have one`,
    `div "216,0" has no left border, where 1 of its 4 siblings have one`,
  ]);
});

void test("in tabs that wrap, a line the first line draws and the second lacks is lost", () => {
  const two = tabs([
    [0, 1, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]).map((one, at) => (at > 2 ? { ...one, box: { ...one.box, x: one.box.x - 200, y: 30 } } : one));
  assert.deepEqual(siblingFaults(two), [
    `div "216,0" has no right border, where 1 of its 4 siblings have one`,
  ]);
});

void test("a border on a side that faces no row is lost from a row like those that keep it", () => {
  const sides = rows([
    [0, 1, 0, 1],
    [0, 1, 0, 0],
    [0, 1, 0, 1],
  ]);
  assert.deepEqual(siblingFaults([page, ...sides]), [
    `div "16,40" has no left border, where 2 of its 3 siblings have one`,
  ]);
  const underlined = tabs([
    [0, 0, 1, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 0],
    [0, 0, 1, 0],
  ]);
  assert.deepEqual(siblingFaults(underlined), [
    `div "216,0" has no bottom border, where 3 of its 4 siblings have one`,
  ]);
  const cards = rows([
    [1, 1, 1, 1],
    [1, 1, 1, 0],
    [1, 0, 1, 1],
  ]);
  assert.deepEqual(siblingFaults([page, ...cards]).toSorted(), [
    `div "16,40" has no left border, where 2 of its 3 siblings have one`,
    `div "16,80" has no right border, where 2 of its 3 siblings have one`,
  ]);
});

void test("rows are one list whichever of them comes first", () => {
  const swapped = listOf([
    ["div|||SPAN,BDI", 1],
    ["div|||SPAN", 1],
    ["div|||SPAN,IMG", 0],
    ["div|||SPAN", 1],
  ]);
  assert.deepEqual(siblingFaults(swapped), [
    `div "16,80" has no bottom border, where 3 of its 4 siblings have one`,
  ]);
  const longer = listOf([
    ["div|||H3,P", 1],
    ["div|||H3,P,DIV,BUTTON", 1],
    ["div|||H3,P", 0],
    ["div|||H3,P", 1],
  ]);
  assert.deepEqual(siblingFaults(longer), [
    `div "16,80" has no bottom border, where 3 of its 4 siblings have one`,
  ]);
});

void test("blocks that share no part, or a heading and the rows under it, are no one list", () => {
  const apart = listOf([
    ["div|||", 1],
    ["div|||P", 0],
    ["div|||BUTTON", 1],
    ["div|||INPUT", 0],
  ]).map((one, at) => (at === 4 ? { ...one, box: { ...one.box, y: 140 } } : one));
  assert.deepEqual(siblingFaults(apart), []);
  assert.deepEqual(gapFaults(apart), []);
  // A heading 24 px above its rows, which stand 16 px apart.
  const headed = [
    page,
    block(0, 16, 0, { kind: "li|||H3" }),
    ...[48, 88, 128].map((y) => block(0, 16, y, { kind: "li|||SPAN" })),
  ];
  assert.deepEqual(gapFaults(headed), []);
});

void test("a row without the line its siblings draw under them is found", () => {
  const list = [
    page,
    ...rows([
      [0, 0, 1, 0],
      [0, 0, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 0],
    ]),
  ];
  assert.deepEqual(siblingFaults(list), [
    `div "16,40" has no bottom border, where 2 of its 4 siblings have one`,
  ]);
});

void test("the last row of a list, and the chosen row with the line it touches, may drop it", () => {
  const ends = [
    page,
    ...rows([
      [0, 0, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 0],
    ]),
  ];
  assert.deepEqual(siblingFaults(ends), []);
  const chosen = [
    page,
    ...rows([
      [0, 0, 1, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 0],
    ]),
  ];
  const current = chosen.map((one, at) => (at === 3 ? { ...one, current: true } : one));
  assert.deepEqual(siblingFaults(current), []);
});

void test("a middle row without the line the first row draws is found, though the last may drop it", () => {
  const list = [
    page,
    ...rows([
      [0, 0, 1, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]),
  ];
  assert.deepEqual(siblingFaults(list), [
    `div "16,40" has no bottom border, where 1 of its 3 siblings have one`,
  ]);
  const underLast = [
    page,
    ...rows([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 1, 0],
    ]),
  ];
  assert.deepEqual(siblingFaults(underLast), []);
});

void test("a row with a part its siblings lack is still a row of their list", () => {
  const kinds = ["li|||SPAN", "li|||SPAN", "li|||SPAN,BDI", "li|||SPAN", "li|||SPAN"];
  const list = [
    page,
    ...kinds.map((kind, at) =>
      block(0, 16, 40 * at, { kind, borders: at === 2 ? [0, 0, 0, 0] : [0, 0, 1, 0] }),
    ),
  ];
  assert.deepEqual(siblingFaults(list), [
    `div "16,80" has no bottom border, where 4 of its 5 siblings have one`,
  ]);
  // A block of other parts is not a row of the list beside it.
  const panel = ["div|||H2,BUTTON", "div|||UL", "div|||BUTTON"].map((kind, at) =>
    block(0, 16, 40 * at, { kind, borders: at === 0 ? [0, 0, 1, 0] : [0, 0, 0, 0] }),
  );
  assert.deepEqual(siblingFaults([page, ...panel]), []);
});

void test("the row at the end of a row of tabs may drop the line between them", () => {
  assert.deepEqual(
    siblingFaults(
      tabs([
        [0, 1, 0, 0],
        [0, 1, 0, 0],
        [0, 0, 0, 0],
      ]),
    ),
    [],
  );
  assert.deepEqual(
    siblingFaults(
      tabs([
        [0, 1, 0, 0],
        [0, 0, 0, 0],
        [0, 1, 0, 0],
      ]),
    ),
    [`div "116,0" has no right border, where 2 of its 3 siblings have one`],
  );
});

void test("a chip framed on every side beside plain text is no row that lost its border", () => {
  const dates = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [1, 1, 1, 1],
  ];
  assert.deepEqual(siblingFaults(tabs(dates)), []);
  const cards = [
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [1, 1, 1, 1],
  ];
  assert.equal(siblingFaults(tabs(cards)).length, 4);
});

void test("rows of one list that stand at different distances are found", () => {
  const list = [page, ...[0, 32, 64, 100].map((y) => block(0, 16, y, { kind: "li|||" }))];
  assert.deepEqual(gapFaults(list), [`The rows of div "16,0" stand 8, 8, 12 px apart`]);
});

void test("an outer closing border on the last row does not make the chosen first row's border a divider", () => {
  const list = [0, 1, 2, 3].map((at) =>
    block(0, 16, 24 * at, {
      kind: "li|||",
      current: at === 0,
      borders: at === 0 || at === 3 ? [0, 0, 1, 0] : [0, 0, 0, 0],
    }),
  );
  assert.deepEqual(siblingFaults([page, ...list]), []);
});

void test("an inline bdi child does not hide a missing start border in ownEdgeFaults", () => {
  const list = [
    block(0, 16, 0, { kind: "div|||", borders: [0, 0, 0, 2] }),
    block(0, 16, 24, { kind: "div|||BDI", borders: [0, 0, 0, 0] }),
    block(0, 16, 48, { kind: "div|||", borders: [0, 0, 0, 2] }),
  ];
  assert.equal(siblingFaults([page, ...list]).length, 1);
});
