import assert from "node:assert/strict";
import { test } from "node:test";
import { noPageOf } from "../../../src/screens/live/no-page.ts";

void test("a page that closed as its form arrived says that the application was sent", () => {
  assert.equal(noPageOf({ applied: true }, true), "applied");
  // The person can also come back to it later.
  assert.equal(noPageOf({ applied: true }, false), "applied");
});

void test("any other page that closed leaves open whether the form arrived", () => {
  assert.equal(noPageOf({}, true), "gone");
  assert.equal(noPageOf(undefined, true), "gone");
  assert.equal(noPageOf({}, false), "none");
});
