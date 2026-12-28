// Where the next card comes up after an answer (next-card.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { scrollFor } from "../../../src/renderer/turn/next-card.ts";

const SHOWS = { from: 100, to: 700 };

void test("a card whose top is hidden or far down comes to the top", () => {
  assert.equal(scrollFor(-200, SHOWS), -308, "it is over the list");
  assert.equal(scrollFor(60, SHOWS), -48, "the line covers its question");
  assert.equal(scrollFor(650, SHOWS), 542, "it begins at the end of the list");
});

void test("one that stands in sight moves nothing", () => {
  assert.equal(scrollFor(100, SHOWS), 0);
  assert.equal(scrollFor(390, SHOWS), 0);
});
