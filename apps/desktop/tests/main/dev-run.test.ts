import assert from "node:assert/strict";
import { test } from "node:test";
import { devOrigin } from "../../src/main/dev-run.ts";

const set = { APPLYCALM_DEV_URL: "http://127.0.0.1:5199/" };

void test("a dev build takes its page from the dev server on this machine", () => {
  assert.equal(devOrigin(set, true), "http://127.0.0.1:5199");
  assert.equal(
    devOrigin({ APPLYCALM_DEV_URL: "http://localhost:5199" }, true),
    "http://localhost:5199",
  );
});

void test("a person's build ignores the variable, even when another program set it", () => {
  assert.equal(devOrigin(set, false), undefined);
});

void test("a dev build refuses a dev server on another machine, or none", () => {
  assert.throws(() => devOrigin({ APPLYCALM_DEV_URL: "http://example.com:5199" }, true));
  assert.throws(() => devOrigin({ APPLYCALM_DEV_URL: "https://127.0.0.1:5199" }, true));
  assert.throws(() => devOrigin({}, true));
});
