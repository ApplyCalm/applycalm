// What the pane says of a tab whose page stays (Next 942): only while that tab is the one on show, as
// the row's Reload acts on it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLastPage, stands, troubleOf } from "../../../src/renderer/workspace/page-closing.ts";

const TABS = [1, 2].map((id) => ({ id, title: "", address: "", visit: 1 }));
const STAYS = { tab: 1, visit: 1, what: "stays" } as const;
const held = () => "held" as const;
const page = (id: number, address = "https://jobs.kestrel.example/7") => ({ id, address });
/** The same tabs, each at its page `visit`. */
const showing = (visit: number) => TABS.map((tab) => ({ ...tab, visit }));

void test("why a page stays shows beside that page alone, and again once the person is back at it", () => {
  assert.equal(troubleOf(STAYS, { tabs: TABS, shown: 0 }, held), "held");
  assert.equal(troubleOf(STAYS, { tabs: TABS, shown: 1 }, held), undefined);
  assert.equal(
    troubleOf(STAYS, { tabs: TABS, shown: 0 }, () => undefined),
    undefined,
  );
});

void test("a close that failed can be tried again from any tab, as it names no button of the bar", () => {
  const failed = { ...STAYS, what: "failed" } as const;
  assert.equal(troubleOf(failed, { tabs: TABS, shown: 1 }, held), "failed");
  assert.equal(troubleOf({ ...STAYS, what: "asks" }, { tabs: TABS, shown: 0 }, held), undefined);
  assert.equal(troubleOf(undefined, undefined, held), undefined);
});

void test("a question about a page the pane has not heard of yet waits for it, and ends with that page", () => {
  const asks = { tab: 1, visit: 2, what: "asks" } as const;
  assert.equal(stands(asks, { tabs: showing(1) }), true, "the answer came before the tab's state");
  assert.equal(stands(asks, { tabs: showing(2) }), true);
  assert.equal(stands(asks, { tabs: showing(3) }), false);
  assert.equal(stands(asks, { tabs: [] }), false);
});

void test("no room for another tab is said while there is none, and not once more after one closed", () => {
  const full = { tab: 0, visit: 0, what: "full" } as const;
  const at = { tabs: TABS, shown: 1 };
  assert.equal(troubleOf(full, { ...at, full: true }, held), "full");
  assert.equal(troubleOf(full, at, held), undefined, "one closed meanwhile");
  assert.equal(stands(full, { tabs: TABS, full: true }), true);
  assert.equal(stands(full, { tabs: TABS }), false);
});

void test("the last page is the one with no other beside it, and an empty tab of the person counts", () => {
  const first = page(1, "");
  assert.equal(isLastPage([first, page(2)], 2), true, "the agent's empty tab stays");
  assert.equal(isLastPage([page(1)], 1), true);
  assert.equal(isLastPage([page(1), page(2)], 2), false);
  assert.equal(isLastPage([first, page(2), page(3)], 2), false);
  assert.equal(isLastPage([first, page(2), page(3, "")], 2), false);
});
