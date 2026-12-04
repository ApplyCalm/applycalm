import assert from "node:assert/strict";
import { test } from "node:test";
import type { Drawn } from "./design-facts.ts";
import {
  edgeFaults,
  gapFaults,
  lineFaults,
  rowFaults,
  nestingFaults,
  scaleFaults,
  siblingFaults,
  spillFaults,
} from "./design.ts";
import { LINE_STRONG, block, page, text, narrower, rtl, rows, tabs } from "./design-fixtures.ts";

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

void test("blocks in one column whose text starts 2 px apart are off one line", () => {
  const column = [page, text(0, 16, 0), text(0, 16, 30), text(0, 18, 60)];
  assert.deepEqual(lineFaults(column), [
    `div "16,0" starts at 16.0, and div "18,60" at 18.0: off one line`,
  ]);
  const indented = [page, text(0, 16, 0), text(0, 32, 30)];
  assert.deepEqual(lineFaults(indented), []);
});

/** A label 80 by 24 px whose text, `size` px tall, stands in its middle. */
const label = (x: number, y: number, size = 16): Drawn =>
  block(0, x, y, {
    box: { x, y, width: 80, height: 24 },
    band: [y + 12 - size / 2, y + 12 + size / 2],
  });

void test("text of one size on one row, its middle 2 px lower than its neighbours', is off the row", () => {
  assert.deepEqual(rowFaults([page, label(16, 0), label(112, 2), label(208, 0)]), [
    `div "16,0" and div "112,2" stand 2.0 px apart on one row`,
  ]);
  assert.deepEqual(rowFaults([page, label(16, 0), label(112, 0), label(208, 0)]), []);
  // Smaller text beside larger sits by its own rule, and text in a column is not a row.
  assert.deepEqual(rowFaults([page, label(16, 0), label(112, 2, 12)]), []);
  assert.deepEqual(rowFaults([page, label(16, 0), label(16, 26)]), []);
});

void test("text a part holds in a wrapper is read on its row, and a stack of lines is not", () => {
  const wrapper = block(0, 112, 0, { box: { x: 112, y: 0, width: 160, height: 24 } });
  const inner = (x: number, y: number): Drawn => ({ ...label(x, y), parent: 2 });
  assert.deepEqual(rowFaults([page, label(16, 0), wrapper, inner(112, 2), inner(200, 2)]), [
    `div "16,0" and div "112,2" stand 2.0 px apart on one row`,
  ]);
  const stack = { ...wrapper, box: { x: 112, y: 0, width: 160, height: 48 } };
  assert.deepEqual(rowFaults([page, label(16, 12), stack, inner(112, 0), inner(112, 24)]), []);
});

void test("a block 2 px in from its siblings with its end kept is off one line, and a centred stack is not", () => {
  const inset = [page, narrower(16, 0, 200), narrower(16, 30, 200), narrower(18, 60, 198)];
  assert.deepEqual(lineFaults(inset), [
    `div "16,0" starts at 16.0, and div "18,60" at 18.0: off one line`,
  ]);
  // A centred stack is told by how its column places its rows, not by where they fall.
  const centred = [page, narrower(16, 0, 200), narrower(18, 30, 196)].map((one, at) =>
    at === 0 ? one : { ...one, sits: "centre" as const },
  );
  assert.deepEqual(lineFaults(centred), []);
});

void test("a block 2 px in from both sides of its siblings, in a column that stretches them, is off one line", () => {
  const both = [page, narrower(16, 0, 200), narrower(16, 30, 200), narrower(18, 60, 196)];
  assert.deepEqual(lineFaults(both), [
    `div "16,0" starts at 16.0, and div "18,60" at 18.0: off one line`,
  ]);
});

void test("a block its column sets at the end starts wherever its width puts it", () => {
  const ended = [page, narrower(16, 0, 328), { ...narrower(24, 30, 320), sits: "end" as const }];
  assert.deepEqual(lineFaults(ended), []);
});

void test("a filled button lines up by its fill, with the pointer on it or not", () => {
  const fill = "rgb(43, 74, 120)";
  // The page, a line of text at 16, and under it a button at `x` whose label is `inset` px in.
  const column = (x: number, inset: number, lit: boolean): Drawn[] => [
    page,
    text(0, 16, 0),
    block(0, x, 30, { control: "button", fill, lit }),
    text(2, x + inset, 34),
  ];
  for (const lit of [false, true]) {
    assert.deepEqual(lineFaults(column(16, 8, lit)), [], `aligned, lit: ${lit}`);
    assert.equal(lineFaults(column(18, 12, lit)).length, 1, `2 px off, lit: ${lit}`);
  }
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

void test("in a column read from the right, the right ends of the lines must meet", () => {
  const shared = [
    rtl(page),
    text(0, 860, 0, { line: [900, 1000] }),
    text(0, 900, 30, { line: [940, 1000] }),
  ];
  assert.deepEqual(lineFaults(shared.map(rtl)), []);
  const off = [
    rtl(page),
    text(0, 860, 0, { line: [900, 1000] }),
    text(0, 900, 30, { line: [940, 997] }),
  ];
  assert.equal(lineFaults(off.map(rtl)).length, 1);
});

void test("a button that draws nothing at rest lines up by its icon, so an inset icon is off", () => {
  const header = [
    page,
    text(0, 264, 12),
    block(0, 264, 60, { control: "button", radius: 6 }),
    block(2, 272, 70, { icon: true, box: { x: 272, y: 70, width: 16, height: 16 } }),
  ];
  assert.equal(lineFaults(header).length, 1);
  const pulled = header.map((one, at) =>
    at === 3 ? { ...one, box: { ...one.box, x: 264 } } : one,
  );
  assert.deepEqual(lineFaults(pulled), []);
});

void test("a highlight on the chosen row may run past the text its neighbours line up with", () => {
  const nav = [
    page,
    text(0, 16, 0),
    block(0, 8, 30, { fill: "rgb(228, 233, 241)", lit: true }),
    text(2, 16, 34),
  ];
  assert.deepEqual(lineFaults(nav), []);
  const resting = nav.map((one, at) => (at === 2 ? { ...one, lit: false } : one));
  assert.equal(lineFaults(resting).length, 1);
});

void test("what a row pushes to its end, as the person's message in the feed, lines up with nothing", () => {
  const feed = [
    page,
    text(0, 16, 0),
    block(0, 16, 30, { pushes: "right" }),
    block(2, 21, 34, { fill: "rgb(239, 237, 231)", radius: 10 }),
  ];
  assert.deepEqual(lineFaults(feed), []);
  const atStart = feed.map((one, at) => (at === 2 ? { ...one, pushes: "left" as const } : one));
  assert.equal(lineFaults(atStart).length, 1);
});

void test("rows of one list that stand at different distances are found", () => {
  const list = [page, ...[0, 32, 64, 100].map((y) => block(0, 16, y, { kind: "li|||" }))];
  assert.deepEqual(gapFaults(list), [`The rows of div "16,0" stand 8, 8, 12 px apart`]);
});

void test("a field whose edge shows under 3 to 1 is found, and one drawn in the strong line is not", () => {
  const faint = [page, block(0, 16, 0, { control: "field", borders: [1, 1, 1, 1], name: "input" })];
  assert.match(edgeFaults(faint).join(), /input's edge shows at 1\.\d\d to 1, under 3 to 1/);
  const strong = [
    page,
    block(0, 16, 0, {
      control: "field",
      borders: [1, 1, 1, 1],
      borderColours: [LINE_STRONG, LINE_STRONG, LINE_STRONG, LINE_STRONG],
    }),
  ];
  assert.deepEqual(edgeFaults(strong), []);
});

void test("a faint field shows no better for a strong edge of the panel far around it", () => {
  const panel = {
    borders: [1, 1, 1, 1],
    borderColours: Array.from({ length: 4 }, () => "rgb(0, 0, 0)"),
  };
  const field = { control: "field" as const, borders: [1, 1, 1, 1], name: "input" };
  const padded = [
    page,
    block(0, 16, 0, { ...panel, box: { x: 16, y: 0, width: 348, height: 84 } }),
    block(1, 40, 24, { ...field, box: { x: 40, y: 24, width: 300, height: 36 } }),
  ];
  assert.match(edgeFaults(padded).join(), /input's edge shows at 1\.\d\d to 1, under 3 to 1/);
  // A frame the field fills, as a search box drawn around its field and icon, is its edge.
  const framed = [
    page,
    block(0, 16, 0, { ...panel, box: { x: 16, y: 0, width: 300, height: 36 } }),
    block(1, 44, 1, {
      control: "field",
      name: "input",
      box: { x: 44, y: 1, width: 271, height: 34 },
    }),
  ];
  assert.deepEqual(edgeFaults(framed), []);
  // A line on one side of a block around the field is no frame of it.
  const lined = [
    page,
    block(0, 16, 0, {
      borders: [0, 0, 0, 2],
      borderColours: Array.from({ length: 4 }, () => "rgb(0, 0, 0)"),
      box: { x: 16, y: 0, width: 300, height: 36 },
    }),
    block(1, 18, 1, {
      control: "field",
      name: "input",
      box: { x: 18, y: 1, width: 296, height: 34 },
    }),
  ];
  assert.match(edgeFaults(lined).join(), /input's edge shows at 1\.00 to 1, under 3 to 1/);
});

void test("a box around a field and the button beside it is the field's edge", () => {
  const box = {
    borders: [1, 1, 1, 1],
    borderColours: [LINE_STRONG, LINE_STRONG, LINE_STRONG, LINE_STRONG],
    radius: 14,
    box: { x: 16, y: 0, width: 328, height: 70 },
  };
  const working = [
    page,
    block(0, 16, 0, box),
    block(1, 25, 9, {
      control: "field",
      name: "textarea",
      box: { x: 25, y: 9, width: 190, height: 52 },
    }),
    block(1, 223, 29, { control: "button", box: { x: 223, y: 29, width: 112, height: 32 } }),
  ];
  assert.deepEqual(edgeFaults(working), []);
});

void test("corners that no edge, fill or shadow shows are found", () => {
  const bare = [page, block(0, 16, 0, { radius: 10, name: "section" })];
  assert.deepEqual(edgeFaults(bare), [
    `section has corners of 10 px that no edge, fill or shadow shows`,
  ]);
  const filled = [page, block(0, 16, 0, { radius: 10, fill: "rgb(239, 237, 231)" })];
  assert.deepEqual(edgeFaults(filled), []);
});

/** A tab its title and close buttons fill, which fills under the pointer or not. */
const tab = (drawsOnHover: boolean) => [
  page,
  block(0, 16, 0, {
    radius: 6,
    name: "li",
    box: { x: 16, y: 0, width: 74, height: 32 },
    drawsOnHover,
  }),
  block(1, 28, 0, { control: "button", box: { x: 28, y: 0, width: 30, height: 32 } }),
  block(1, 62, 4, { control: "button", box: { x: 62, y: 4, width: 24, height: 24 } }),
];

void test("a tab that fills under the pointer shows its corners then, and one that never does is found", () => {
  assert.deepEqual(edgeFaults(tab(true)), []);
  assert.deepEqual(edgeFaults(tab(false)), [
    "li has corners of 6 px that no edge, fill or shadow shows",
  ]);
});

void test("a framed block its column sets at its end still starts at its frame", () => {
  const column = [
    page,
    text(0, 16, 0),
    text(0, 16, 30),
    block(0, 18, 60, { borders: [1, 1, 1, 1], pushes: "right" }),
  ];
  assert.equal(lineFaults(column).length, 1);
});

void test("a faint field shows no better for a panel that also holds its label", () => {
  const panel = {
    borders: [1, 1, 1, 1],
    borderColours: Array.from({ length: 4 }, () => "rgb(0, 0, 0)"),
    box: { x: 16, y: 0, width: 320, height: 72 },
  };
  const labelled = [
    page,
    block(0, 16, 0, panel),
    text(1, 28, 24, { box: { x: 28, y: 24, width: 120, height: 24 } }),
    block(1, 160, 17, {
      control: "field",
      borders: [1, 1, 1, 1],
      name: "input",
      box: { x: 160, y: 17, width: 164, height: 38 },
    }),
  ];
  assert.match(edgeFaults(labelled).join(), /input's edge shows at 1\.\d\d to 1, under 3 to 1/);
});

void test("a card drawn inside a card is found", () => {
  const card = { radius: 10, borders: [1, 1, 1, 1], box: { x: 16, y: 0, width: 400, height: 200 } };
  const inner = { ...card, name: "article", box: { x: 32, y: 16, width: 300, height: 80 } };
  assert.equal(nestingFaults([page, block(0, 16, 0, card), block(1, 32, 16, inner)]).length, 1);
});

void test("a part that runs past the edge of the panel it sits on is found", () => {
  const track = { borders: [1, 1, 1, 1], radius: 10, box: { x: 100, y: 0, width: 36, height: 20 } };
  const thumb = { name: "span", box: { x: 121, y: 2, width: 30, height: 16 } };
  assert.deepEqual(spillFaults([page, block(0, 100, 0, track), block(1, 121, 2, thumb)]), [
    `span runs 15 px past the edge of div "100,0"`,
  ]);
});

void test("a corner or a space off the tokens' scale is found", () => {
  assert.deepEqual(scaleFaults([block(-1, 0, 0, { radius: 8, name: "aside" })]), [
    `aside has corners of 8 px, off the scale 0, 4, 6, 10, 14`,
  ]);
  assert.deepEqual(scaleFaults([block(-1, 0, 0, { padding: [13, 0, 0, 0], name: "aside" })]), [
    `aside has a space of 13 px, off the 2 px steps`,
  ]);
});

void test("one corner, or the space between columns, off the scale is found", () => {
  const corner = block(-1, 0, 0, { radius: 6, corners: [6, 7, 6, 6], name: "aside" });
  assert.deepEqual(scaleFaults([corner]), [
    `aside has corners of 7 px, off the scale 0, 4, 6, 10, 14`,
  ]);
  assert.deepEqual(scaleFaults([block(-1, 0, 0, { columnGap: 3, name: "aside" })]), [
    `aside has a space of 3 px, off the 2 px steps`,
  ]);
});
