import assert from "node:assert/strict";
import { test } from "node:test";
import { SHAPES, shapeAt } from "./shapes.ts";

void test("gives each made-up form at its own address, whatever step it asks for", () => {
  assert.deepEqual(
    SHAPES.map(({ name }) => name),
    ["workday-shape", "icims-shape", "taleo-shape", "successfactors-shape", "accordion-shape"],
  );
  for (const { address } of SHAPES) {
    const page = shapeAt(address);
    assert.match(page ?? "", /Orchard Lane/);
    assert.equal(shapeAt(`${address}?step=profile`), page);
  }
});

void test("gives nothing for another page of its host and for another host", () => {
  assert.equal(shapeAt("https://workday-shape.example/submit"), undefined);
  assert.equal(shapeAt("https://apply.workable.com/apply"), undefined);
  assert.equal(shapeAt("https://other-shape.example/apply"), undefined);
});
