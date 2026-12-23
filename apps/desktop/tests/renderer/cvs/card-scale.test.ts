import assert from "node:assert/strict";
import { test } from "node:test";
import { scaleFor } from "../../../src/renderer/cvs/card-scale.ts";

void test("a card takes the smallest picture that fills it", () => {
  // The corner is half the page, so 198.5, 397 and 794 pixels wide at the three scales.
  assert.equal(scaleFor(156), 0.5);
  assert.equal(scaleFor(198), 0.5);
  assert.equal(scaleFor(199), 1);
  assert.equal(scaleFor(364), 1);
  assert.equal(scaleFor(397), 1);
  assert.equal(scaleFor(398), 2);
});

void test("a card wider than the largest picture takes that one", () => {
  assert.equal(scaleFor(900), 2);
});
