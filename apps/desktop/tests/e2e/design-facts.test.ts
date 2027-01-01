import assert from "node:assert/strict";
import { test } from "node:test";
import { drawnFrom, type Seen } from "./design-facts.ts";
import { edgeFaults, lineFaults, scaleFaults } from "./design.ts";

const SOLID = {
  "border-top-style": "solid",
  "border-top-color": "rgb(140, 135, 124)",
  "border-top-width": "1px",
};

/** A line's box, 16 px tall. */
const at = (x: number, y: number, width: number) => ({ x, y, width, height: 16 });

/** What the page tells of a plain block, 200 by 24 px at 16, 40, with any styles given. */
const seen = (more: Partial<Seen> = {}, style: Record<string, string> = {}): Seen => ({
  parent: -1,
  tag: "div",
  role: "",
  part: "",
  label: "Orchard Lane",
  children: "",
  box: { x: 16, y: 40, width: 200, height: 24 },
  pieces: [],
  tabbable: false,
  disabled: false,
  ticks: false,
  current: false,
  lit: false,
  hoverFill: "rgba(0, 0, 0, 0)",
  hoverShadow: "none",
  hoverCursor: "auto",
  ...more,
  style: {
    display: "block",
    overflow: "visible",
    position: "static",
    "background-color": "rgba(0, 0, 0, 0)",
    ...style,
  },
});

void test("a border shows only with a style and a colour that does not let all through", () => {
  const [solid, none, clear] = drawnFrom([
    seen({}, SOLID),
    seen({}, { ...SOLID, "border-top-style": "none" }),
    seen({}, { ...SOLID, "border-top-color": "rgba(0, 0, 0, 0)" }),
  ]);
  assert.deepEqual(solid?.borders, [1, 0, 0, 0]);
  assert.deepEqual(none?.borders, [0, 0, 0, 0]);
  assert.deepEqual(clear?.borders, [0, 0, 0, 0]);
});

void test("a field's edge is judged by the colour of the side it draws", () => {
  const white = seen(
    { box: { x: 0, y: 0, width: 1280, height: 800 } },
    { "background-color": "rgb(255, 255, 255)" },
  );
  const under = (colour: string, top: Record<string, string>) =>
    seen(
      { parent: 0, tag: "input" },
      {
        "border-bottom-style": "solid",
        "border-bottom-width": "1px",
        "border-bottom-color": colour,
        "border-top-width": "1px",
        ...top,
      },
    );
  const faint = drawnFrom([
    white,
    under("rgb(222, 218, 209)", {
      "border-top-style": "none",
      "border-top-color": "rgb(29, 28, 26)",
    }),
  ]);
  assert.match(edgeFaults(faint).join(), /input "Orchard Lane"'s edge shows at 1\.\d\d to 1/);
  const strong = drawnFrom([
    white,
    under("rgb(140, 135, 124)", {
      "border-top-style": "solid",
      "border-top-color": "rgba(0, 0, 0, 0)",
    }),
  ]);
  assert.deepEqual(edgeFaults(strong), []);
});

void test("a block says where its column sets it: at the centre, at the end, or stretched", () => {
  const column = seen({}, { display: "flex", "flex-direction": "column", "align-items": "normal" });
  const centring = seen(
    {},
    { display: "flex", "flex-direction": "column", "align-items": "center" },
  );
  const grid = seen({}, { display: "grid", "justify-items": "center" });
  const prose = seen({}, { "text-align": "center" });
  const child = (parent: number, style: Record<string, string> = {}) => seen({ parent }, style);
  const drawn = drawnFrom([
    column,
    child(0, { "align-self": "flex-end" }),
    child(0, { "align-self": "auto" }),
    centring,
    child(3, { "align-self": "auto" }),
    grid,
    child(5, { "justify-self": "auto" }),
    prose,
    child(7, { display: "inline-block" }),
    child(7),
  ]);
  assert.deepEqual(
    drawn.map((one) => one.sits),
    ["", "end", "", "", "centre", "", "centre", "", "centre", ""],
  );
});

void test("each corner, and the space between rows and between columns, are read", () => {
  const corners = {
    "border-top-left-radius": "6px",
    "border-top-right-radius": "7px",
    "border-bottom-right-radius": "6px",
    "border-bottom-left-radius": "6px",
  };
  const [card] = drawnFrom([seen({}, { ...corners, "row-gap": "8px", "column-gap": "3px" })]);
  assert.deepEqual(card?.corners, [6, 7, 6, 6]);
  assert.equal(card?.radius, 7);
  assert.equal(card?.gap, 8);
  assert.equal(card?.columnGap, 3);
});

void test("the line is the first line of the element's own text, cut to its box", () => {
  const pieces = [
    { x: 20, y: 44, width: 80, height: 16 },
    { x: 100, y: 44, width: 140, height: 16 },
    { x: 4, y: 62, width: 40, height: 16 },
  ];
  const [cut] = drawnFrom([seen({ pieces })]);
  assert.deepEqual(cut?.line, [20, 216]);
});

void test("the band of the first line runs from its top to its bottom, centred or not", () => {
  const pieces = [at(60, 44, 80), at(20, 62, 120)];
  const [centred, none] = drawnFrom([seen({ pieces }, { "text-align": "center" }), seen()]);
  assert.deepEqual(centred?.band, [44, 60]);
  assert.equal(none?.band, null);
});

void test("text that is centred, or no text of its own, marks no line", () => {
  const pieces = [{ x: 60, y: 44, width: 80, height: 16 }];
  const [centred, flexCentred, none] = drawnFrom([
    seen({ pieces }, { "text-align": "center" }),
    seen({ pieces }, { display: "inline-flex", "justify-content": "center" }),
    seen(),
  ]);
  assert.equal(centred?.line, null);
  assert.equal(flexCentred?.line, null);
  assert.equal(none?.line, null);
});

void test("a block that pushes what it holds to a side says which, in its own direction", () => {
  const pieces = [{ x: 140, y: 44, width: 60, height: 16 }];
  const row = { display: "flex", "flex-direction": "row", "justify-content": "flex-end" };
  const drawn = drawnFrom([
    seen({ pieces }, { "text-align": "end" }),
    seen({ pieces }, { "text-align": "right" }),
    seen({ pieces }, { "text-align": "left", direction: "rtl" }),
    seen({}, row),
    seen({}, { ...row, direction: "rtl" }),
    seen({ pieces }, { display: "flex", "flex-direction": "column", "justify-content": "center" }),
    seen({ pieces }, { "text-align": "start" }),
  ]);
  assert.deepEqual(
    drawn.map((one) => one.pushes),
    ["right", "right", "left", "right", "left", "", ""],
  );
  assert.deepEqual(drawn.at(-1)?.line, [140, 200]);
});

void test("in Arabic, an English title set to the start edge is not pushed to its end", () => {
  const rtl = { direction: "rtl" };
  const page = seen({ box: { x: 0, y: 0, width: 1280, height: 800 } }, rtl);
  // Each row holds an English title at the start edge and a time at the end, of its own width.
  const row = (parent: number, y: number, time: number): Seen[] => [
    seen({ parent: 0, tag: "li", box: { ...at(1036, y, 228), height: 24 } }, rtl),
    seen(
      { parent, box: at(1100, y, 160), pieces: [at(1140, y, 120)] },
      { direction: "ltr", "text-align": "right" },
    ),
    seen({ parent, box: at(1040, y, time), pieces: [at(1040, y, time)] }, rtl),
  ];
  const drawn = drawnFrom([page, ...row(1, 40, 20), ...row(4, 80, 30)]);
  assert.equal(drawn[2]?.pushes, "right");
  assert.deepEqual(lineFaults(drawn), []);
});

void test("an icon button that centres its icon still lines up by the icon", () => {
  const page = seen(
    { box: { x: 0, y: 0, width: 1280, height: 800 } },
    { "background-color": "rgb(255, 255, 255)" },
  );
  const title = seen({
    parent: 0,
    box: { x: 264, y: 12, width: 300, height: 20 },
    pieces: [{ x: 264, y: 12, width: 120, height: 20 }],
  });
  const button = seen(
    { parent: 0, tag: "button", box: { x: 264, y: 60, width: 32, height: 32 } },
    { display: "inline-grid", "justify-items": "center", "justify-content": "normal" },
  );
  const icon = seen({ parent: 2, tag: "svg", box: { x: 272, y: 68, width: 16, height: 16 } });
  const drawn = drawnFrom([page, title, button, icon]);
  assert.equal(drawn[2]?.pushes, "");
  assert.equal(lineFaults(drawn).length, 1);
});

void test("each part keeps whether it showed a highlight", () => {
  const lit = drawnFrom([seen({ tag: "a", current: true, lit: true }), seen({ tag: "a" })]).map(
    (one) => one.lit,
  );
  assert.deepEqual(lit, [true, false]);
});

// The list rules excuse a chosen row's own lines, never a row lit for a moment by a drag.
void test("a part that files are dragged over may show a highlight, and is no chosen row", () => {
  const [over] = drawnFrom([seen({ tag: "a", lit: true })]);
  assert.deepEqual([over?.lit, over?.current], [true, false]);
});

void test("fields, buttons and plain blocks are told apart by tag, role and tab stop", () => {
  const controls = drawnFrom([
    seen({ tag: "input" }),
    seen({ role: "combobox" }),
    seen({ tag: "input", role: "combobox" }),
    // A button that opens a list, as a picker's does, is pressed and shown by its words.
    seen({ tag: "button", role: "combobox" }),
    seen({ tag: "a" }),
    seen({ tabbable: true }),
    seen({ role: "switch" }),
    seen(),
  ]).map((one) => one.control);
  assert.deepEqual(controls, [
    "field",
    "field",
    "field",
    "button",
    "button",
    "button",
    "button",
    "",
  ]);
});

void test("buttons, links, the choices of a menu and a box's label are pressed, unless switched off", () => {
  const read = drawnFrom([
    seen({ tag: "button" }),
    seen({ tag: "a" }),
    seen({ role: "menuitemradio" }),
    seen({ role: "option" }),
    seen({ tag: "label", ticks: true }),
    seen({ tag: "button", disabled: true }),
    seen({ role: "menuitem", disabled: true }),
    seen({ tag: "label", ticks: true, disabled: true }),
    seen({ tag: "label" }),
    seen({ tabbable: true }),
    seen({ tag: "input" }),
  ]);
  assert.deepEqual(
    read.map((one) => one.pressable),
    [true, true, true, true, true, false, false, false, false, false, false],
  );
  assert.deepEqual(
    read.map((one) => one.off),
    [false, false, false, false, false, true, true, true, false, false, false],
  );
});

void test("the cursor is the one under the pointer, not the one at rest", () => {
  const [shown] = drawnFrom([
    seen({ tag: "button", hoverCursor: "pointer" }, { cursor: "default" }),
  ]);
  assert.equal(shown?.cursor, "pointer");
});

void test("a block that hides what spills clips, and one placed out of the flow floats", () => {
  const [hidden, fixed, plain] = drawnFrom([
    seen({}, { overflow: "hidden auto" }),
    seen({}, { position: "fixed" }),
    seen(),
  ]);
  assert.deepEqual([hidden?.clips, hidden?.floats], [true, false]);
  assert.deepEqual([fixed?.clips, fixed?.floats], [false, true]);
  assert.deepEqual([plain?.clips, plain?.floats], [false, false]);
});

void test("an element reads in its direction, and its name holds its part and its words", () => {
  const [arabic] = drawnFrom([
    seen({ part: "status", label: "قيد التنفيذ" }, { direction: "rtl" }),
  ]);
  assert.equal(arabic?.rtl, true);
  assert.equal(arabic?.name, 'div[data-part=status] "قيد التنفيذ"');
});

void test("a corner rounder across than down is read by both its radii", () => {
  const [oval] = drawnFrom([seen({}, { "border-top-left-radius": "6px 7px" })]);
  assert.ok(oval !== undefined);
  assert.deepEqual(scaleFaults([oval]), [
    'div "Orchard Lane" has corners of 7 px, off the scale 0, 4, 6, 10, 14',
  ]);
});

void test("a header that sticks as the page scrolls is read in the flow of its column", () => {
  const [sticky, fixed] = drawnFrom([
    seen({}, { position: "sticky" }),
    seen({}, { position: "fixed" }),
  ]);
  assert.deepEqual([sticky?.floats, fixed?.floats], [false, true]);
});

void test("a header that sticks is told apart from the rows it scrolls over", () => {
  const [sticky, plain] = drawnFrom([seen({}, { position: "sticky" }), seen()]);
  assert.deepEqual([sticky?.sticks, plain?.sticks], [true, false]);
});

/** Borders on every side in `colour`. */
const framed = (colour: string) =>
  Object.fromEntries(
    ["top", "right", "bottom", "left"].flatMap((side) => [
      [`border-${side}-style`, "solid"],
      [`border-${side}-width`, "1px"],
      [`border-${side}-color`, colour],
    ]),
  );

void test("a faint field shows no better for a panel that also holds its label element", () => {
  const ground = { box: { x: 0, y: 0, width: 1280, height: 800 } };
  const drawn = drawnFrom([
    seen(ground, { "background-color": "rgb(255, 255, 255)" }),
    seen({ parent: 0, box: { x: 16, y: 0, width: 320, height: 72 } }, framed("rgb(0, 0, 0)")),
    seen({ parent: 1, tag: "label", box: at(28, 28, 120), pieces: [at(28, 28, 80)] }),
    seen(
      { parent: 1, tag: "input", label: "Kestrel", box: { x: 160, y: 17, width: 164, height: 38 } },
      framed("rgb(240, 240, 240)"),
    ),
  ]);
  assert.match(edgeFaults(drawn).join(), /input "Kestrel"'s edge shows at 1\.\d\d to 1/);
});
