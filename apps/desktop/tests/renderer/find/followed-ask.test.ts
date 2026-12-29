// Whether the press for more on a list asks whose new jobs to compare (ARCHITECTURE §6.6). Made-up
// data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  asksWhose,
  isTicked,
  manyToCompare,
  waitingJobs,
} from "../../../src/renderer/find/followed-ask.ts";

void test("Look again asks whose jobs to compare, or goes to the list's pages when none is new", () => {
  assert.ok(!asksWhose({ follows: false, pages: true }, 3));
  assert.ok(asksWhose({ follows: true, pages: true }, 3));
  // With no page to look at, the question says that nothing is new, and since when.
  assert.ok(asksWhose({ follows: true, pages: false }, 0));
  assert.ok(!asksWhose({ follows: true, pages: true }, 0));
});

const LISTED = {
  id: "1",
  name: "Kestrel Maps",
  words: "",
  system: "lever",
  readAt: null,
  dueAt: "2026-12-29T09:00:00.000Z",
  problem: null,
  jobs: [],
  left: 0,
} as const;

void test("while nobody knows how many jobs wait, the press asks", () => {
  for (const followed of [undefined, { failed: true } as const]) {
    assert.equal(waitingJobs(followed), undefined);
    assert.ok(asksWhose({ follows: true, pages: true }, waitingJobs(followed)));
    assert.ok(!asksWhose({ follows: false, pages: true }, waitingJobs(followed)));
  }
});

void test("with no job to compare, the pages of the list are left to look at", () => {
  const none = { employers: [{ ...LISTED, waiting: 0 }] };
  const some = { employers: [{ ...LISTED, waiting: 60 }] };
  assert.equal(manyToCompare(some, 60, false), 40);
  assert.equal(manyToCompare(some, 0, false), 0);
  assert.equal(manyToCompare(none, 0, true), 0);
  assert.equal(manyToCompare(none, 0, false), undefined);
  // Where they could not be read, the pages can be looked at all the same.
  assert.equal(manyToCompare({ failed: true }, 0, true), 0);
  assert.equal(manyToCompare(undefined, 0, true), undefined);
});

void test("every employer is ticked at first, and the ones they had ticked as the question comes again", () => {
  assert.ok(isTicked("1", new Map(), undefined));
  assert.ok(!isTicked("1", new Map([["1", false]]), undefined));
  assert.ok(!isTicked("1", new Map(), ["2"]));
  assert.ok(isTicked("2", new Map(), ["2"]));
  assert.ok(isTicked("1", new Map([["1", true]]), ["2"]));
});
