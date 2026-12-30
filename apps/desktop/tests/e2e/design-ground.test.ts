import assert from "node:assert/strict";
import { test } from "node:test";
import type { Drawn } from "./design-facts.ts";
import { gapFaults } from "./design-lists.ts";
import { designFaults, edgeFaults, lineFaults } from "./design.ts";
import { block, CLEAR, page, WHITE } from "./design-fixtures.ts";

const DARK = "rgb(28, 27, 25)";

void test("a dark page is the ground of its parts, as a light one is", () => {
  const dark = { ...page, fill: DARK };
  const wide = block(0, -8, 40, { box: { x: -8, y: 40, width: 1300, height: 24 } });
  assert.deepEqual(designFaults([dark, wide]), designFaults([page, wide]));
});

void test("a field with no edge on a page that is no bigger is found, light or dark", () => {
  const field = block(0, 0, 0, {
    control: "field",
    name: "input",
    box: { x: 0, y: 0, width: 200, height: 40 },
  });
  const small = { ...page, box: { x: 0, y: 0, width: 400, height: 80 } };
  for (const fill of [DARK, page.fill])
    assert.match(
      edgeFaults([{ ...small, fill }, field]).join(),
      /input's edge shows at 1\.00 to 1/,
    );
});

void test("a centred icon or bordered block nudged 2 px off centre is caught, while equal middles pass", () => {
  const heading = block(0, 100, 0, {
    sits: "centre",
    line: [100, 200],
    box: { x: 100, y: 0, width: 100, height: 24 },
  });
  const shiftedIcon = block(0, 132, 32, {
    sits: "centre",
    icon: true,
    borders: [1, 1, 1, 1],
    box: { x: 132, y: 32, width: 40, height: 40 },
  });
  assert.equal(lineFaults([page, heading, shiftedIcon]).length, 1);

  const filledNarrow = block(0, 100, 0, {
    sits: "centre",
    fill: "rgb(20, 20, 20)",
    box: { x: 100, y: 0, width: 100, height: 24 },
  });
  const filledWide = block(0, 98, 32, {
    sits: "centre",
    fill: "rgb(20, 20, 20)",
    box: { x: 98, y: 32, width: 104, height: 24 },
  });
  assert.deepEqual(lineFaults([page, filledNarrow, filledWide]), []);
});

void test("an unedged padded button in an end-aligned column whose text stops short is caught", () => {
  const copy = block(0, 100, 0, {
    sits: "end",
    line: [100, 216],
    box: { x: 100, y: 0, width: 116, height: 24 },
  });
  const plainButton = block(0, 136, 32, {
    sits: "end",
    padding: [0, 8, 0, 8],
    line: [144, 208],
    box: { x: 136, y: 32, width: 80, height: 24 },
  });
  assert.equal(lineFaults([page, copy, plainButton]).length, 1);
});

void test("a transparent rounded tile whose hover fill matches the body hover fill is caught", () => {
  const hoverGrey = "rgb(240, 240, 240)";
  const hoveredPage = { ...page, hoverFill: hoverGrey };
  const tile = block(0, 16, 16, {
    radius: 6,
    corners: [6, 6, 6, 6],
    hoverFill: hoverGrey,
    box: { x: 16, y: 16, width: 120, height: 40 },
  });
  assert.equal(edgeFaults([hoveredPage, tile]).length, 1);
});

/** A tile 120 by 40 with corners of 6 px, in a gray panel, both as `tile` and `panel` say. */
const inPanel = (tile: Partial<Drawn>, panel: Partial<Drawn>) => [
  page,
  block(0, 0, 0, {
    fill: "rgb(240, 240, 240)",
    hoverFill: "rgb(240, 240, 240)",
    box: { x: 0, y: 0, width: 400, height: 200 },
    ...panel,
  }),
  block(1, 16, 16, {
    radius: 6,
    corners: [6, 6, 6, 6],
    box: { x: 16, y: 16, width: 120, height: 40 },
    ...tile,
  }),
];

void test("a fill under the pointer is weighed against what the pointer leaves behind it", () => {
  const white = { hoverFill: WHITE };
  assert.equal(edgeFaults(inPanel(white, { hoverFill: CLEAR })).length, 1);
  assert.equal(edgeFaults(inPanel(white, { hoverFill: WHITE })).length, 1);
  assert.deepEqual(edgeFaults(inPanel(white, {})), []);
});

void test("a see-through fill is weighed as it looks on its ground", () => {
  const half = "rgba(255, 255, 255, 0.5)";
  const white = { fill: WHITE, hoverFill: WHITE };
  const sameLit = { fill: "rgb(232, 232, 235)", hoverFill: "rgb(232, 232, 235)" };
  assert.equal(edgeFaults(inPanel({ fill: half, hoverFill: half }, white)).length, 1);
  assert.equal(edgeFaults(inPanel({ hoverFill: half }, white)).length, 1);
  // The same white shows on gray, and black shows on white.
  assert.deepEqual(edgeFaults(inPanel({ fill: half, hoverFill: half }, {})), []);
  assert.deepEqual(edgeFaults(inPanel({ fill: "rgba(0, 0, 0, 0.5)" }, white)), []);
  // As the browser computes the app's own `bg-lit/60`.
  const lit = "oklab(0.931074 0.000912517 -0.00389558 / 0.6)";
  assert.equal(edgeFaults(inPanel({ hoverFill: lit }, sameLit)).length, 1);
  assert.deepEqual(edgeFaults(inPanel({ hoverFill: lit }, white)), []);
  // A ground of that kind is read too, so the edge of what sits on it is not taken for a lost one.
  const field = {
    control: "field",
    name: "input",
    borders: [1, 1, 1, 1],
    borderColours: Array(4).fill("rgb(0, 0, 0)"),
  } as const;
  const paper = { fill: "oklab(1 0 0)", hoverFill: "oklab(1 0 0)" };
  assert.deepEqual(edgeFaults(inPanel(field, paper)), []);
  // Under a see-through panel lies the page, so a tile of the colour they make together is lost.
  const made = { fill: "rgb(191, 191, 191)", hoverFill: "rgb(191, 191, 191)" };
  const veil = { fill: "rgba(0, 0, 0, 0.25)", hoverFill: "rgba(0, 0, 0, 0.25)" };
  assert.equal(edgeFaults(inPanel(made, veil)).length, 1);
});

void test("blocks that share only a word set apart in their text are no list", () => {
  const parts = ["BUTTON", "INPUT", "IMG"].map((tag, at) =>
    block(0, 16, [0, 48, 108][at] ?? 0, { kind: `div|||BDI,${tag}` }),
  );
  assert.deepEqual(gapFaults([page, ...parts]), []);
  // Lines of text alone, one with a word set apart, are.
  const lines = ["", "BDI", ""].map((tags, at) =>
    block(0, 16, [0, 48, 108][at] ?? 0, { kind: `div|||${tags}` }),
  );
  assert.equal(gapFaults([page, ...lines]).length, 1);
});
