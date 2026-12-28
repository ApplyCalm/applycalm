// Whether the press for more on a list asks whose new jobs to compare (ARCHITECTURE §6.6). Made-up
// data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { asksWhose, isTicked } from "../../../src/renderer/find/followed-ask.ts";

void test("Look again asks whose jobs to compare, or goes to the list's pages when none is new", () => {
  assert.ok(!asksWhose({ follows: false, pages: true }, 3));
  assert.ok(asksWhose({ follows: true, pages: true }, 3));
  // With no page to look at, the question says that nothing is new, and since when.
  assert.ok(asksWhose({ follows: true, pages: false }, 0));
  assert.ok(!asksWhose({ follows: true, pages: true }, 0));
});

void test("every employer is ticked at first, and the ones they had ticked as the question comes again", () => {
  assert.ok(isTicked("1", new Map(), undefined));
  assert.ok(!isTicked("1", new Map([["1", false]]), undefined));
  assert.ok(!isTicked("1", new Map(), ["2"]));
  assert.ok(isTicked("2", new Map(), ["2"]));
  assert.ok(isTicked("1", new Map([["1", true]]), ["2"]));
});
