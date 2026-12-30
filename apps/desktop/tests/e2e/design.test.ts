import assert from "node:assert/strict";
import { test } from "node:test";
import type { Drawn } from "./design-facts.ts";
import {
  edgeFaults,
  lineFaults,
  rowFaults,
  nestingFaults,
  scaleFaults,
  spillFaults,
} from "./design.ts";
import { CLEAR, LINE_STRONG, WHITE, block, page, text, narrower, rtl } from "./design-fixtures.ts";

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

const placed = (sits: "centre" | "end", x: number, y: number, width: number): Drawn => ({
  ...narrower(x, y, width),
  sits,
});

void test("rows a column sets at its centre or its end, 2 px apart there, are off one line", () => {
  assert.deepEqual(
    lineFaults([page, placed("centre", 16, 0, 200), placed("centre", 18, 30, 200)]),
    [`div "16,0" has its middle at 116.0, and div "18,30" at 118.0: off one line`],
  );
  assert.deepEqual(lineFaults([page, placed("end", 16, 0, 200), placed("end", 18, 30, 200)]), [
    `div "16,0" ends at 216.0, and div "18,30" at 218.0: off one line`,
  ]);
  // Rows of different widths that share a middle or an end stand on one line.
  assert.deepEqual(
    lineFaults([page, placed("centre", 16, 0, 200), placed("centre", 66, 30, 100)]),
    [],
  );
  assert.deepEqual(lineFaults([page, placed("end", 16, 0, 200), placed("end", 116, 30, 100)]), []);
  const endsRtl = [page, placed("end", 16, 0, 200), placed("end", 18, 30, 100)].map(rtl);
  assert.deepEqual(lineFaults(endsRtl), [
    `div "16,0" ends at 16.0, and div "18,30" at 18.0: off one line`,
  ]);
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

/** A tab its title and close buttons fill, drawn under the pointer as `hover` gives. */
const tab = (hover: Partial<Drawn>) => [
  page,
  block(0, 16, 0, {
    radius: 6,
    name: "li",
    box: { x: 16, y: 0, width: 74, height: 32 },
    ...hover,
  }),
  block(1, 28, 0, { control: "button", box: { x: 28, y: 0, width: 30, height: 32 } }),
  block(1, 62, 4, { control: "button", box: { x: 62, y: 4, width: 24, height: 24 } }),
];

void test("a tab that fills under the pointer shows its corners then, and one that never does is found", () => {
  assert.deepEqual(edgeFaults(tab({ hoverFill: "rgb(239, 237, 231)" })), []);
  assert.deepEqual(edgeFaults(tab({ hoverShadow: true })), []);
  const never = ["li has corners of 6 px that no edge, fill or shadow shows"];
  assert.deepEqual(edgeFaults(tab({})), never);
  // A fill under the pointer the same as the ground, or one that lets all through, shows nothing.
  assert.deepEqual(edgeFaults(tab({ hoverFill: WHITE })), never);
  assert.deepEqual(edgeFaults(tab({ hoverFill: CLEAR })), never);
});

void test("a fill under the pointer shows nothing on a row the pointer fills the same", () => {
  const sunken = "rgb(239, 237, 231)";
  const row = [
    page,
    block(0, 0, 0, { box: { x: 0, y: 0, width: 400, height: 48 }, hoverFill: sunken }),
    block(1, 16, 8, {
      radius: 6,
      name: "li",
      box: { x: 16, y: 8, width: 74, height: 32 },
      hoverFill: sunken,
    }),
  ];
  assert.deepEqual(edgeFaults(row), ["li has corners of 6 px that no edge, fill or shadow shows"]);
});

void test("a framed block that pushes what it holds to its end still starts at its frame", () => {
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

const panel = (corners: readonly number[]): Drawn =>
  block(-1, 0, 0, {
    name: "aside",
    radius: Math.max(...corners),
    corners,
    box: { x: 0, y: 0, width: 120, height: 40 },
  });

void test("a corner a part of a pixel off the scale is found, and one that is only counted so is not", () => {
  const off = ["aside has corners of 6.4 px, off the scale 0, 4, 6, 10, 14"];
  assert.deepEqual(scaleFaults([panel([6.4, 6.4, 6.4, 6.4])]), off);
  assert.deepEqual(scaleFaults([panel([6, 6.4, 6, 6])]), off);
  assert.deepEqual(scaleFaults([panel([6.00001, 6, 5.99999, 6])]), []);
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

void test("a framed block its column sets at its end, a few pixels in, is off one line", () => {
  const column = [
    page,
    text(0, 16, 0),
    text(0, 16, 30),
    block(0, 18, 60, {
      borders: [1, 1, 1, 1],
      sits: "end",
      box: { x: 18, y: 60, width: 198, height: 24 },
    }),
  ];
  assert.equal(lineFaults(column).length, 1);
});

void test("a header that sticks over a scrolled row leaves the rest of its column judged", () => {
  const column = [
    page,
    block(0, 16, 0, {
      sticks: true,
      line: [16, 136],
      box: { x: 16, y: 0, width: 200, height: 40 },
    }),
    narrower(16, 20, 200),
    narrower(16, 60, 200),
    narrower(18, 100, 198),
  ];
  assert.deepEqual(lineFaults(column), [
    `div "16,0" starts at 16.0, and div "18,100" at 18.0: off one line`,
  ]);
});

void test("text a wrapper holds after a smaller badge is read on its row too", () => {
  const wrapper = block(0, 112, 0, { box: { x: 112, y: 0, width: 160, height: 24 } });
  const inner = (x: number, y: number, size: number): Drawn => ({
    ...label(x, y, size),
    parent: 2,
  });
  assert.deepEqual(rowFaults([page, label(16, 0), wrapper, inner(112, 0, 12), inner(200, 2, 16)]), [
    `div "16,0" and div "200,2" stand 2.0 px apart on one row`,
  ]);
});

void test("a letter set in the middle of two lines beside it is no row with either line", () => {
  const row = block(0, 16, 0, { box: { x: 16, y: 0, width: 300, height: 45 } });
  const wrapper = block(1, 16, 0, { box: { x: 16, y: 0, width: 300, height: 45 } });
  const column = block(2, 112, 0, { box: { x: 112, y: 0, width: 200, height: 45 } });
  const avatar = { ...label(16, 10.5), parent: 2 };
  const lines = [label(112, 0), label(112, 21)].map((line) => ({ ...line, parent: 4 }));
  assert.deepEqual(rowFaults([page, row, wrapper, avatar, column, ...lines]), []);
});
