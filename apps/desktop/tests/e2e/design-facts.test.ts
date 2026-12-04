import assert from "node:assert/strict";
import { test } from "node:test";
import { drawnFrom, type Seen } from "./design-facts.ts";

const SOLID = {
  "border-top-style": "solid",
  "border-top-color": "rgb(140, 135, 124)",
  "border-top-width": "1px",
};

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
  current: false,
  lit: false,
  ...more,
  style: { display: "block", overflow: "visible", position: "static", ...style },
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

void test("the line is the first line of the element's own text, cut to its box", () => {
  const pieces = [
    { x: 20, y: 44, width: 80, height: 16 },
    { x: 100, y: 44, width: 140, height: 16 },
    { x: 4, y: 62, width: 40, height: 16 },
  ];
  const [cut] = drawnFrom([seen({ pieces })]);
  assert.deepEqual(cut?.line, [20, 216]);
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

void test("fields, buttons and plain blocks are told apart by tag, role and tab stop", () => {
  const controls = drawnFrom([
    seen({ tag: "input" }),
    seen({ role: "combobox" }),
    seen({ tag: "a" }),
    seen({ tabbable: true }),
    seen({ role: "switch" }),
    seen(),
  ]).map((one) => one.control);
  assert.deepEqual(controls, ["field", "field", "button", "button", "button", ""]);
});

void test("a block that hides what spills clips, and one placed out of the flow floats", () => {
  const [hidden, fixed, plain] = drawnFrom([
    seen({}, { overflow: "hidden auto" }),
    seen({}, { position: "sticky" }),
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
