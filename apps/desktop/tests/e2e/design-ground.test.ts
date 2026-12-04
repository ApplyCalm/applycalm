import assert from "node:assert/strict";
import { test } from "node:test";
import { designFaults, edgeFaults } from "./design.ts";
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
