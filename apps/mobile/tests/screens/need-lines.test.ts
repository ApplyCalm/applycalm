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

void test("a row names the email or the pack that is ready on the computer", () => {
  const made = { ...ROW, kind: "ready", onComputer: true } as const;
  assert.deepEqual(needLines({ ...made, made: "email" }), ["emailMade", "onComputer"]);
  assert.deepEqual(needLines({ ...made, made: "pack" }), ["packMade", "onComputer"]);
});

void test("a form whose page closed with the app is to be filled again, on the computer", () => {
  const gone = { ...ROW, kind: "form", refill: true, onComputer: true } as const;
  assert.deepEqual(needLines(gone), ["refill", "onComputer"]);
});

void test("a job board's site or a frame's is not called the employer's", () => {
  assert.deepEqual(needLines({ ...ROW, kind: "site" }), ["site"]);
  assert.deepEqual(needLines({ ...ROW, kind: "site", otherSite: true }), ["otherSite"]);
});
