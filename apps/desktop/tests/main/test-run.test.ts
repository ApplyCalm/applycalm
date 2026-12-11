import assert from "node:assert/strict";
import { test } from "node:test";
import { testRun } from "../../src/main/test-run.ts";

const set = { APPLYCALM_BACKGROUND: "1", APPLYCALM_USER_DATA: "/tmp/applycalm-test" };
const LOCAL = " http://127.0.0.1:4173  http://localhost:4173 ";

void test("a test build runs in the background and in the folder the test names", () => {
  assert.deepEqual(testRun(set, true), {
    background: true,
    userData: "/tmp/applycalm-test",
    fail: undefined,
    providerRoot: undefined,
    localSites: [],
  });
});

void test("a person's build ignores the variables, even when another program set them", () => {
  assert.deepEqual(
    testRun(
      {
        ...set,
        APPLYCALM_FAIL: "start",
        APPLYCALM_PROVIDER_ROOT: "/x",
        APPLYCALM_LOCAL_SITES: LOCAL,
      },
      false,
    ),
    {
      background: false,
      userData: undefined,
      fail: undefined,
      providerRoot: undefined,
      localSites: [],
    },
  );
});

void test("a test build with no variable runs as a person's build does", () => {
  assert.deepEqual(testRun({}, true), {
    background: false,
    userData: undefined,
    fail: undefined,
    providerRoot: undefined,
    localSites: [],
  });
  const empty = {
    APPLYCALM_USER_DATA: "",
    APPLYCALM_PROVIDER_ROOT: "",
    APPLYCALM_LOCAL_SITES: " ",
  };
  assert.deepEqual(testRun(empty, true), {
    background: false,
    userData: undefined,
    fail: undefined,
    providerRoot: undefined,
    localSites: [],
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

void test("a test build lets the agent open the sites of its own form servers, each named alone", () => {
  assert.deepEqual(testRun({ APPLYCALM_LOCAL_SITES: LOCAL }, true).localSites, [
    "http://127.0.0.1:4173",
    "http://localhost:4173",
  ]);
});
