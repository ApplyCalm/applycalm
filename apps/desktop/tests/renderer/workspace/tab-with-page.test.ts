import assert from "node:assert/strict";
import { test } from "node:test";
import type { TabState } from "../../../src/shared/browser.ts";
import { tabWithPage } from "../../../src/renderer/workspace/tab-with-page.ts";

const EMPTY: TabState = {
  address: "",
  title: "",
  canGoBack: false,
  canGoForward: false,
  loading: false,
  tabs: [{ id: 1, title: "", address: "", visit: 0 }],
  shown: 0,
  look: "system",
};

void test("a tab that waits for its first page has none on show", () => {
  assert.equal(tabWithPage(undefined), undefined);
  assert.equal(tabWithPage(EMPTY), undefined);
});

void test("a first page that loads, failed or crashed is on show, though it has no address yet", () => {
  const loads: TabState = { ...EMPTY, loading: true };
  const failed: TabState = { ...EMPTY, failed: "ERR_TIMED_OUT" };
  assert.equal(tabWithPage(loads), loads);
  assert.equal(tabWithPage(failed), failed);
  const crashed: TabState = { ...EMPTY, crashed: true };
  assert.equal(tabWithPage(crashed), crashed);
});
