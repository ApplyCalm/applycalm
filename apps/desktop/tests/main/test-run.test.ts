import assert from "node:assert/strict";
import { test } from "node:test";
import { testRun } from "../../src/main/test-run.ts";

const set = { APPLYCALM_BACKGROUND: "1", APPLYCALM_USER_DATA: "/tmp/applycalm-test" };

void test("a test build runs in the background and in the folder the test names", () => {
  assert.deepEqual(testRun(set, true), {
    background: true,
    userData: "/tmp/applycalm-test",
    fail: undefined,
    providerRoot: undefined,
  });
});

void test("a person's build ignores the variables, even when another program set them", () => {
  assert.deepEqual(
    testRun({ ...set, APPLYCALM_FAIL: "start", APPLYCALM_PROVIDER_ROOT: "/x" }, false),
    {
      background: false,
      userData: undefined,
      fail: undefined,
      providerRoot: undefined,
    },
  );
});

void test("a test build with no variable runs as a person's build does", () => {
  assert.deepEqual(testRun({}, true), {
    background: false,
    userData: undefined,
    fail: undefined,
    providerRoot: undefined,
  });
  assert.deepEqual(testRun({ APPLYCALM_USER_DATA: "", APPLYCALM_PROVIDER_ROOT: "" }, true), {
    background: false,
    userData: undefined,
    fail: undefined,
    providerRoot: undefined,
  });
});

void test("a test build fails on cue as it starts, or at each move to another page", () => {
  assert.equal(testRun({ APPLYCALM_FAIL: "start" }, true).fail, "start");
  assert.equal(testRun({ APPLYCALM_FAIL: "moves" }, true).fail, "moves");
  assert.equal(testRun({ APPLYCALM_FAIL: "later" }, true).fail, undefined);
});

void test("a test build looks for providers' tools only in the folder the test names", () => {
  assert.equal(
    testRun({ APPLYCALM_PROVIDER_ROOT: "/tmp/applycalm-providers" }, true).providerRoot,
    "/tmp/applycalm-providers",
  );
});
