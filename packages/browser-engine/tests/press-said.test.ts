// Which press a frame tells of, of those the app heard. A frame that could tell of any other would
// have the app take what one press landed on for what the person pressed next.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Press, pressAt } from "../src/press-said.ts";

const SAID = {
  text: "Application",
  fields: ["name", "email"],
  password: false,
  file: false,
  invalid: false,
  buttons: ["Submit application"],
  pressed: "Submit application",
};
const press = (at: number, told = false): Press => ({
  at,
  landed: new Map(told ? [[1, SAID]] : []),
});

void test("a frame tells of the press it heard, though a later one came before it told", () => {
  const presses = [press(1_000), press(1_300)];
  assert.equal(pressAt(presses, 1_004), presses[0]);
  assert.equal(pressAt(presses, 1_304), presses[1]);
});

void test("a press the app did not hear tells of nothing", () => {
  assert.equal(pressAt([], 1_000), undefined);
  assert.equal(pressAt([press(1_000)], 2_001), undefined);
  assert.equal(pressAt([press(2_001)], 1_000), undefined);
});

void test("a press a frame told of already is no other frame's, nor is the one before it", () => {
  assert.equal(pressAt([press(1_000), press(1_300, true)], 1_304), undefined);
});
