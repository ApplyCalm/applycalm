import assert from "node:assert/strict";
import { test } from "node:test";
import { needLines } from "../../src/screens/need-lines.ts";
import { ROW } from "../link/phone-here.ts";

void test("a row says what waits, that it is in the line and that only the computer answers it", () => {
  assert.deepEqual(needLines(ROW), ["question"]);
  assert.deepEqual(needLines({ ...ROW, kind: "form", onComputer: true }), ["form", "onComputer"]);
  // Both wait in the browser tab, which the person can open on the phone.
  assert.deepEqual(needLines({ ...ROW, kind: "form" }), ["form"]);
  assert.deepEqual(needLines({ ...ROW, kind: "ready" }), ["ready"]);
  const both = needLines({ ...ROW, kind: "form", inLine: true, onComputer: true });
  assert.deepEqual(both, ["form", "inLine", "onComputer"]);
});

void test("a job board's site or a frame's is not called the employer's", () => {
  assert.deepEqual(needLines({ ...ROW, kind: "site" }), ["site"]);
  assert.deepEqual(needLines({ ...ROW, kind: "site", otherSite: true }), ["otherSite"]);
});

void test("what stopped the agent is over once the person asked for the next turn", () => {
  assert.deepEqual(needLines({ ...ROW, kind: "failed" }), ["failed"]);
  assert.deepEqual(needLines({ ...ROW, kind: "failed", inLine: true }), ["inLine"]);
  assert.deepEqual(needLines({ ...ROW, kind: "agent", inLine: true, onComputer: true }), [
    "inLine",
  ]);
});
