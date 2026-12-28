// Whether the press for more on a list asks whose new jobs to compare (ARCHITECTURE §6.6). Made-up
// data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { asksWhose } from "../../../src/renderer/find/followed-ask.ts";

void test("Look again asks whose jobs to compare, or goes to the list's pages when none is new", () => {
  assert.ok(!asksWhose({ follows: false, pages: true }, 3));
  assert.ok(asksWhose({ follows: true, pages: true }, 3));
  // With no page to look at, the question says that nothing is new, and since when.
  assert.ok(asksWhose({ follows: true, pages: false }, 0));
  assert.ok(!asksWhose({ follows: true, pages: true }, 0));
});
