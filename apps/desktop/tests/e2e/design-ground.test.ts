import assert from "node:assert/strict";
import { test } from "node:test";
import { designFaults, edgeFaults, lineFaults } from "./design.ts";
import { block, page } from "./design-fixtures.ts";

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
