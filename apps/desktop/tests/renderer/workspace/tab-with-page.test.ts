import assert from "node:assert/strict";
import { test } from "node:test";
import type { TabState } from "../../../src/shared/browser.ts";
import { tabsOpen, tabWithPage } from "../../../src/renderer/workspace/tab-with-page.ts";

const EMPTY: TabState = {
  address: "",
  title: "",
  canGoBack: false,
  canGoForward: false,
  loading: false,
  tabs: [{ id: 1, title: "", address: "" }],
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

void test("every tab a page opened counts as open, and the first one once it has a page", () => {
  const first = { id: 1, title: "Form", address: "https://orchard.example/form" };
  const blank = { id: 2, title: "", address: "" };
  const waiting = { id: 1, title: "", address: "" };
  const page = { ...EMPTY, address: first.address, tabs: [first] };
  assert.equal(tabsOpen(undefined), 0);
  assert.equal(tabsOpen(EMPTY), 0);
  assert.equal(tabsOpen({ ...EMPTY, loading: true }), 1);
  assert.equal(tabsOpen(page), 1);
  // The page that opened it can have written a form into a tab with no address.
  assert.equal(tabsOpen({ ...EMPTY, tabs: [first, blank], shown: 1 }), 2);
  const result = { id: 3, title: "Result", address: "https://boards.example/result" };
  assert.equal(
    tabsOpen({ ...page, address: result.address, tabs: [waiting, result], shown: 1 }),
    1,
  );
});
