import assert from "node:assert/strict";
import { test } from "node:test";
import type { Drawn } from "./design-facts.ts";
import {
  edgeFaults,
  gapFaults,
  lineFaults,
  nestingFaults,
  scaleFaults,
  siblingFaults,
  spillFaults,
} from "./design.ts";

const WHITE = "rgb(255, 255, 255)";
const CLEAR = "rgba(0, 0, 0, 0)";
const LINE = "rgb(222, 218, 209)";
const LINE_STRONG = "rgb(140, 135, 124)";

/** A drawn element: by default a plain block on white that draws nothing of its own. */
const block = (parent: number, x: number, y: number, more: Partial<Drawn> = {}): Drawn => ({
  parent,
  name: `div "${x},${y}"`,
  kind: "div|||",
  box: { x, y, width: 200, height: 24 },
  rtl: false,
  line: null,
  pushes: "",
  icon: false,
  borders: [0, 0, 0, 0],
  borderColour: LINE,
  fill: CLEAR,
  shadow: false,
  radius: 0,
  padding: [0, 0, 0, 0],
  gap: 0,
  control: "",
  current: false,
  lit: false,
  clips: false,
  floats: false,
  ...more,
});
const page = block(-1, 0, 0, { box: { x: 0, y: 0, width: 1280, height: 800 }, fill: WHITE });
const text = (parent: number, x: number, y: number, more: Partial<Drawn> = {}): Drawn =>
  block(parent, x, y, { line: [x, x + 120], ...more });
const narrower = (x: number, y: number, width: number): Drawn =>
  text(0, x, y, { box: { x, y, width, height: 24 } });
const rtl = (one: Drawn): Drawn => ({ ...one, rtl: true });
const rows = (lines: readonly (readonly number[])[], more: Partial<Drawn> = {}): Drawn[] =>
  lines.map((borders, at) => block(0, 16, 40 * at, { borders, kind: "li|||", ...more }));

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

void test("blocks in one column whose text starts 2 px apart are off one line", () => {
  const column = [page, text(0, 16, 0), text(0, 16, 30), text(0, 18, 60)];
  assert.deepEqual(lineFaults(column), [
    `div "16,0" starts at 16.0, and div "18,60" at 18.0: off one line`,
  ]);
  const indented = [page, text(0, 16, 0), text(0, 32, 30)];
  assert.deepEqual(lineFaults(indented), []);
});

void test("a block 2 px in from its siblings with its end kept is off one line, and a centred stack is not", () => {
  const inset = [page, narrower(16, 0, 200), narrower(16, 30, 200), narrower(18, 60, 198)];
  assert.deepEqual(lineFaults(inset), [
    `div "16,0" starts at 16.0, and div "18,60" at 18.0: off one line`,
  ]);
  const centred = [page, narrower(16, 0, 200), narrower(18, 30, 196)];
  assert.deepEqual(lineFaults(centred), []);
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
    block(0, 16, 0, { control: "field", borders: [1, 1, 1, 1], borderColour: LINE_STRONG }),
  ];
  assert.deepEqual(edgeFaults(strong), []);
});

void test("corners that no edge, fill or shadow shows are found", () => {
  const bare = [page, block(0, 16, 0, { radius: 10, name: "section" })];
  assert.deepEqual(edgeFaults(bare), [
    `section has corners of 10 px that no edge, fill or shadow shows`,
  ]);
  const filled = [page, block(0, 16, 0, { radius: 10, fill: "rgb(239, 237, 231)" })];
  assert.deepEqual(edgeFaults(filled), []);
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
