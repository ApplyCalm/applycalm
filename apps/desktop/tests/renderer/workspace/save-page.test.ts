// Whether the browser toolbar's Save this job button is available for the shown tab's state.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TabState } from "../../../src/shared/browser.ts";
import { canSavePage } from "../../../src/renderer/workspace/save-page.ts";

const tab = (address: string, failed?: string, loading = false): TabState => ({
  address,
  title: "Job",
  canGoBack: false,
  canGoForward: false,
  loading,
  ...(failed === undefined ? {} : { failed }),
  tabs: [{ id: 1, title: "Job", address, visit: 1 }],
  shown: 0,
  look: "system",
});

void test("canSavePage enables Save this job only for loaded http and https pages while idle", () => {
  assert.equal(canSavePage(undefined), false);
  assert.equal(canSavePage(tab("")), false);
  assert.equal(canSavePage(tab("about:blank")), false);
  assert.equal(canSavePage(tab("file:///tmp/job.html")), false);
  assert.equal(canSavePage(tab("https://orchard-lane.example/job", "ERR_FAILED")), false);
  assert.equal(canSavePage(tab("https://orchard-lane.example/job", undefined, true)), false);
  assert.equal(canSavePage(tab("https://user:pass@orchard-lane.example/job")), false);
  assert.equal(canSavePage(tab("https://orchard-lane.example/job"), true), false);
  assert.equal(canSavePage(tab("https://orchard-lane.example/job")), true);
  assert.equal(canSavePage(tab("http://127.0.0.1:8080/employer")), true);
  assert.equal(canSavePage(tab("https://www.linkedin.com/jobs/view/1")), true);
});
