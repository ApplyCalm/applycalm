import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import {
  coloursOf,
  PageAskToPointSchema,
  parsePagePointEvent,
  PointStepSchema,
} from "../../src/shared/page-point.ts";

const field = {
  question: "Which city do you live in?",
  kind: "textbox",
  nth: 1,
  of: 1,
  page: "https://jobs.example.com/apply",
};

void test("the colour of the outline is read from the app's links, and nothing else passes for one", () => {
  assert.deepEqual(coloursOf("#c84200"), { r: 200, g: 66, b: 0 });
  const takes = Schema.is(PageAskToPointSchema);
  assert.equal(takes({ application: "7", session: 1, colour: "#F8b07a" }), true);
  for (const colour of ["", "c84200", "#fff", "#c84200;", "red"])
    assert.equal(takes({ application: "7", session: 1, colour }), false, colour);
  assert.equal(takes({ application: "seven", session: 1, colour: "#c84200" }), false);
  assert.equal(takes({ application: "7", colour: "#c84200" }), false, "it names its pointing");
});

/** How well `colour` shows on white and on black, as WCAG counts contrast. */
function showsOn(colour: { readonly r: number; readonly g: number; readonly b: number }) {
  const [r = 0, g = 0, b = 0] = [colour.r, colour.g, colour.b].map((part) =>
    part / 255 <= 0.03928 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4,
  );
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return Math.min(1.05 / (light + 0.05), (light + 0.05) / 0.05);
}

void test("the outline shows on a white page and on a black one, whatever the colour of the app's links", () => {
  // The dark appearance's accents are pale, and those for more contrast are nearly black.
  for (const colour of ["#ffffff", "#f0b27a", "#c84200", "#05323b", "#000000"])
    assert.ok(showsOn(coloursOf(colour)) >= 3, colour);
});

void test("a step goes one field on or back", () => {
  const takes = Schema.is(PointStepSchema);
  assert.deepEqual([1, -1, 0, 2, "1"].map(takes), [true, true, false, false, false]);
});

void test("the page hears a field by its question and kind, and nothing it holds", () => {
  const named = { application: "7", session: 2 };
  assert.deepEqual(
    parsePagePointEvent({ ...named, kind: "picked", field: { ...field, value: "Hamburg" } }),
    { ...named, kind: "picked", field },
  );
  assert.deepEqual(parsePagePointEvent({ ...named, kind: "over" }), { ...named, kind: "over" });
  assert.throws(() => parsePagePointEvent({ ...named, kind: "picked" }));
  assert.throws(() => parsePagePointEvent({ ...named, kind: "ended", why: "bored" }));
});

void test("what the page hears says whose form it is about, and which pointing", () => {
  for (const kind of [
    { kind: "over" },
    { kind: "picked", field },
    { kind: "ended", why: "moved" },
  ]) {
    assert.throws(() => parsePagePointEvent({ ...kind, application: "7" }), kind.kind);
    assert.throws(() => parsePagePointEvent({ ...kind, session: 2 }), kind.kind);
  }
});
