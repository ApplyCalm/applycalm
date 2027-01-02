import assert from "node:assert/strict";
import { test } from "node:test";
import { ANSWERED } from "../../../../../packages/core/tests/phone-side/open-here.ts";
import { noPageOf } from "../../../src/screens/live/no-page.ts";

const REST = { ...ANSWERED, busy: false, turn: null };
const SENT = { ...REST, applied: true } as const;

void test("a page that closed as its form arrived says that the application was sent", () => {
  assert.equal(noPageOf(SENT, true), "applied");
  // The person can also come back to it later.
  assert.equal(noPageOf(SENT, false), "applied");
});

void test("any other page that closed leaves open whether the form arrived", () => {
  assert.equal(noPageOf(REST, true), "gone");
  assert.equal(noPageOf(undefined, true), "gone");
  assert.equal(noPageOf(REST, false), "none");
});

void test("an application sent before whose agent works again is not said to be sent", () => {
  assert.equal(noPageOf({ ...SENT, busy: true }, true), "gone");
  assert.equal(noPageOf({ ...SENT, waits: "question" }, false), "none");
});
