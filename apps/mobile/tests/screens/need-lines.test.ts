import assert from "node:assert/strict";
import { test } from "node:test";
import { needLines } from "../../src/screens/need-lines.ts";
import { ROW } from "../link/phone-here.ts";

void test("a row says what waits and that only the computer answers it", () => {
  assert.deepEqual(needLines(ROW), ["question"]);
  assert.deepEqual(needLines({ ...ROW, kind: "form", onComputer: true }), ["form", "onComputer"]);
  // Both wait in the browser tab, which the person can open on the phone.
  assert.deepEqual(needLines({ ...ROW, kind: "form" }), ["form"]);
  assert.deepEqual(needLines({ ...ROW, kind: "ready" }), ["ready"]);
  assert.deepEqual(needLines({ ...ROW, kind: "next" }), ["next"]);
});

void test("a job board's site or a frame's is not called the employer's", () => {
  assert.deepEqual(needLines({ ...ROW, kind: "site" }), ["site"]);
  assert.deepEqual(needLines({ ...ROW, kind: "site", otherSite: true }), ["otherSite"]);
});
