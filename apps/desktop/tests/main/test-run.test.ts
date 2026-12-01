import assert from "node:assert/strict";
import { test } from "node:test";
import { testRun } from "../../src/main/test-run.ts";

const set = { APPLYCALM_BACKGROUND: "1", APPLYCALM_USER_DATA: "/tmp/applycalm-test" };

void test("a test build runs in the background and in the folder the test names", () => {
  assert.deepEqual(testRun(set, true), { background: true, userData: "/tmp/applycalm-test" });
});

void test("a person's build ignores both variables, even when another program set them", () => {
  assert.deepEqual(testRun(set, false), { background: false, userData: undefined });
});

void test("a test build with neither variable runs as a person's build does", () => {
  assert.deepEqual(testRun({}, true), { background: false, userData: undefined });
  assert.deepEqual(testRun({ APPLYCALM_USER_DATA: "" }, true), {
    background: false,
    userData: undefined,
  });
});
