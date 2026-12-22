import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { activityCheck, boxesByFile, testRun } from "../../src/main/test-run.ts";

const set = { APPLYCALM_BACKGROUND: "1", APPLYCALM_USER_DATA: "/tmp/applycalm-test" };
const LOCAL = " http://127.0.0.1:4173  http://localhost:4173 ";

void test("only a test build with its own folder can interrupt activity reads", () => {
  const data = mkdtempSync(join(tmpdir(), "applycalm-activity-"));
  try {
    const env = { APPLYCALM_USER_DATA: data };
    mkdirSync(join(data, "workspace"));
    writeFileSync(join(data, "workspace", "fail-browser-activity"), "");
    assert.equal(activityCheck(testRun(env, false).userData), undefined);
    assert.equal(activityCheck(testRun({}, true).userData), undefined);
    const check = activityCheck(testRun(env, true).userData);
    assert.ok(check);
    assert.throws(check, /Browser activity unavailable/);
  } finally {
    rmSync(data, { recursive: true, force: true });
  }
});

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

void test("a hidden run writes what a box says, and answers it as the test does", async () => {
  const data = mkdtempSync(join(tmpdir(), "applycalm-boxes-"));
  const draw = boxesByFile(data);
  const asked = { message: "Send your application?", buttons: ["OK", "Cancel"], cancelId: 1 };
  try {
    const first = draw(asked);
    assert.equal(readFileSync(join(data, "box-asked"), "utf8"), asked.message);
    writeFileSync(join(data, "box-answer"), "0");
    assert.deepEqual(await first, { response: 0, checkboxChecked: false });
    // The next box waits for an answer of its own, and one whose page went takes Cancel.
    const gone = new AbortController();
    const second = draw({ ...asked, checkboxLabel: "No more of these", signal: gone.signal });
    const offered = `${asked.message}\nNo more of these`;
    assert.equal(readFileSync(join(data, "box-asked"), "utf8"), offered);
    gone.abort();
    assert.deepEqual(await second, { response: 1, checkboxChecked: false });
  } finally {
    rmSync(data, { recursive: true, force: true });
  }
});
