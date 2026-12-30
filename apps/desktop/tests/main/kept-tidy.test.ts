// The tabs that close as nothing waits in them any more, so pages that are over do not add up
// (ARCHITECTURE §4.1).
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { browser } from "./kept-tabs-browser.ts";

/** Sets of tabs that nine applications had, all of them out of work by now. */
function leftOver(first: number) {
  const made = browser(first);
  const all = Array.from({ length: 9 }, (_, at) => at + 1);
  for (const application of all) {
    made.waiting.add(application);
    // More than the app keeps can be there, as the person opened them.
    made.tabs.persons(application);
  }
  return { ...made, all };
}

void test("tabs that wait for nobody close but for a few, and none a form waits in", () => {
  const { tabs, closed, all, end } = leftOver(10_700);
  try {
    tabs.tidy();
    assert.deepEqual(closed, [], "each holds a form");
    for (const application of all.slice(0, 7)) tabOwners.leaveOwner(application);
    tabs.tidy();
    assert.deepEqual(closed, [10_700, 10_701]);
    assert.deepEqual([tabs.of(8)?.page.id, tabs.of(9)?.page.id], [10_707, 10_708]);
    tabs.tidy();
    assert.equal(closed.length, 2);
  } finally {
    end();
  }
});

void test("tabs on show, those Undo can bring back and those with a form on its way stay", () => {
  const { tabs, closed, undoing, held, popups, looked, working, all, end } = leftOver(10_800);
  try {
    for (const application of all) tabOwners.leaveOwner(application);
    const shown = tabs.all().find(({ page }) => page.id === 10_805);
    undoing.add(10_801);
    held.add(10_802);
    popups.set(10_803, [10_890]);
    looked.add(10_804);
    working.add(20);
    assert.equal(tabs.take(20).page.id, 10_800);
    tabs.tidy(shown);
    assert.deepEqual(closed, [10_806], "the first that nothing keeps");
    held.clear();
    popups.clear();
    tabs.tidy(shown);
    assert.deepEqual(closed, [10_806, 10_802]);
  } finally {
    end();
  }
});
