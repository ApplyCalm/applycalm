// Whether Look again on a list asks whose new jobs to compare (ARCHITECTURE §6.6). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { asksWhose } from "../../../src/renderer/find/followed-ask.ts";

const page = {
  id: "1",
  title: "Map board",
  site: "jobs.example.com",
  why: "",
  jobs: 2,
  last: true,
  signIn: false,
  own: true,
  trouble: null,
  goesOn: null,
  inLook: false,
};

void test("Look again asks whose jobs to compare, or goes to the list's pages when none is new", () => {
  assert.ok(!asksWhose({ follows: false, pages: [page] }, 3));
  assert.ok(asksWhose({ follows: true, pages: [page] }, 3));
  // With no page to look at, the question says that nothing is new, and since when.
  assert.ok(asksWhose({ follows: true, pages: [] }, 0));
  assert.ok(asksWhose({ follows: true, pages: [{ ...page, jobs: null }] }, 0));
  assert.ok(!asksWhose({ follows: true, pages: [page] }, 0));
});
