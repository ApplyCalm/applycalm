// What the pane says of a tab whose page stays (Next 942): only while that tab is the one on show, as
// the row's Reload acts on it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { troubleOf } from "../../../src/renderer/workspace/page-closing.ts";

const TABS = [1, 2].map((id) => ({ id, title: "", address: "", visit: 1 }));
const STAYS = { tab: 1, visit: 1, what: "stays" } as const;
const held = () => "held" as const;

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
