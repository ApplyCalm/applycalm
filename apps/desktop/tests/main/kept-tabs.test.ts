// The tabs the browser keeps for the applications whose page waits for the person, and those it
// gives the agent's next turn (ARCHITECTURE §4.1).
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { formsBeside, keptTabs, MOST_KEPT, waitsApart } from "../../src/main/kept-tabs.ts";

const pageOf = (id: number) => ({ id, isDestroyed: () => false });

/** One form of each application on each tab, but none of the first one's on the tab 9301. */
const heldForms = (application: number, tabId = 0): ReadonlySet<string> =>
  new Set(application === 1 && tabId === 9301 ? [] : [`${application} on ${tabId}`]);

/** Tabs whose pages count up from `first`, where the applications in `waiting` keep theirs. */
function browser(first: number) {
  const waiting = new Set<number>();
  const popups = new Map<number, number[]>();
  let made = 0;
  const tabs = keptTabs(
    () => ({ page: pageOf(first + (made += 1) - 1) }),
    (application) => waiting.has(application),
    ({ id }) => (popups.get(id) ?? []).map(pageOf),
  );
  /** A turn of `application` starts and binds its page, as its reader does. */
  const turn = (application: number) => {
    tabs.take(application);
    const { id } = tabs.agents().page;
    tabOwners.bindPrimary(id, application);
    return id;
  };
  const end = () => {
    for (const { page } of tabs.all()) tabOwners.forget(page.id);
  };
  return { tabs, waiting, popups, turn, end };
}

void test("the next application works in the same tab until a page waits for the person there", () => {
  const { tabs, waiting, turn, end } = browser(9100);
  try {
    assert.deepEqual([turn(1), turn(2)], [9100, 9100]);
    waiting.add(2);
    assert.equal(turn(3), 9101, "the filled form keeps its tab");
    assert.equal(tabs.of(2)?.page.id, 9100);
    assert.equal(turn(2), 9100, "its own turn goes back to its form");
    assert.equal(turn(4), 9101, "and the next one takes the tab no page needs");
    // Its person sent the form and moved it out of work.
    waiting.add(4);
    tabOwners.leaveOwner(2);
    assert.equal(turn(5), 9100);
  } finally {
    end();
  }
});

void test("there is room for a turn until every kept tab holds a page that waits", () => {
  const { tabs, waiting, turn, end } = browser(9200);
  try {
    const all = Array.from({ length: MOST_KEPT + 1 }, (_, at) => at + 1);
    for (const application of all) {
      assert.equal(tabs.room(application), true);
      waiting.add(application);
      turn(application);
    }
    assert.equal(tabs.room(99), false);
    assert.equal(tabs.room(1), true, "an application with tabs of its own has them");
    waiting.delete(3);
    assert.equal(tabs.room(99), true);
    waiting.add(3);
    // A turn the person starts all the same loses no form.
    assert.equal(turn(99), 9200 + MOST_KEPT + 1);
  } finally {
    end();
  }
});

void test("the agent's tabs are its own and those opened from it, and only their forms drop", () => {
  const { tabs, waiting, popups, turn, end } = browser(9300);
  const kept = { ...tabs, showsAgents: () => true };
  try {
    assert.deepEqual(tabs.agentTabs(), []);
    waiting.add(1);
    turn(1);
    turn(2);
    popups.set(9301, [9350]);
    assert.deepEqual(tabs.agentTabs(), [9301, 9350]);
    const apart = [9300, 9301, 9350].map((id) => waitsApart(kept, id));
    assert.deepEqual(apart, [true, false, false]);
    assert.equal(waitsApart(undefined, 9300), false);
    assert.equal(formsBeside({ heldForms }, [1, 2]), undefined);
    const dropped = ["2 on 9301", "1 on 9350", "2 on 9350"];
    assert.deepEqual(formsBeside({ kept, heldForms }, [1, 2]), new Set(dropped));
  } finally {
    end();
  }
});
