import assert from "node:assert/strict";
import { test } from "node:test";
import { placeOf, withKnown } from "../../../src/renderer/applications/recording-place.ts";

const picture = (at: number, run = 1) => ({ run, at });
const LISTED = [picture(10), picture(20), picture(30)];

void test("the player starts at the first picture and stays at the one it is at", () => {
  assert.equal(placeOf(LISTED, undefined), 0);
  assert.equal(placeOf(LISTED, picture(20)), 1);
  assert.equal(placeOf(LISTED.slice(1), picture(20)), 0, "an old picture went");
  assert.equal(placeOf([...LISTED, picture(40)], picture(30)), 2, "a new picture came");
});

void test("the player goes to the next picture once its own one is gone", () => {
  assert.equal(placeOf(LISTED.slice(1), picture(10)), 0);
  assert.equal(placeOf([picture(10), picture(30)], picture(20)), 1);
  assert.equal(placeOf([picture(10), picture(20)], picture(30)), 1, "none is later");
  assert.equal(placeOf(LISTED, picture(20, 2)), 2, "one of another turn");
});

void test("a new list keeps the pictures known before as they were", () => {
  const known = [picture(10), picture(20)];
  const [first, second, third] = withKnown(known, LISTED);
  assert.equal(first, known[0]);
  assert.equal(second, known[1]);
  assert.equal(third, LISTED[2]);
  assert.deepEqual(withKnown(known, [picture(20)]), [picture(20)]);
});
