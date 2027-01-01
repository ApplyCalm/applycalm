// The tabs that close as nothing waits in them any more, so pages that are over do not add up
// (ARCHITECTURE §4.1).
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { browser, MOST_KEPT } from "./kept-tabs-browser.ts";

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

void test("a close that leads to another tidy takes no set of a form with it", () => {
  const { tabs, closed, closes, held, all, end } = leftOver(10_900);
  try {
    for (const application of all.slice(0, 8)) tabOwners.leaveOwner(application);
    // The phone lets its page go as the first set closes.
    held.add(10_907);
    closes.leads = () => {
      held.clear();
      delete closes.leads;
      tabs.tidy();
    };
    tabs.tidy();
    assert.deepEqual(closed, [10_900, 10_901, 10_902]);
    assert.equal(tabs.of(9)?.page.id, 10_908, "the form of the ninth is still there");
    assert.equal(tabs.all().length, 6);
  } finally {
    end();
  }
});

void test("a set with a form on its way makes no room for one in another profile", () => {
  const { tabs, closed, held, waiting, profiles, all, end } = leftOver(11_000);
  try {
    waiting.delete(1);
    held.add(11_000);
    profiles.set(30, "2");
    tabs.persons(30);
    assert.deepEqual(closed, []);
    waiting.delete(2);
    profiles.set(31, "3");
    tabs.persons(31);
    assert.deepEqual(closed, [11_001]);
    assert.equal(tabs.of(all.at(-1))?.page.id, 11_008);
  } finally {
    end();
  }
});

void test("no turn of another application takes tabs whose form is on its way", () => {
  const { tabs, held, turn, end } = browser(11_100);
  try {
    const sends = turn(1);
    // Its person marked it as applied before the site answered.
    held.add(sends);
    tabOwners.leaveOwner(1);
    assert.equal(tabs.room(2), true);
    assert.equal(turn(2), 11_101);
    tabOwners.leaveOwner(2);
    held.clear();
    assert.equal(tabs.all().length, 2);
    assert.ok([sends, 11_101].includes(turn(3)), "the site answered, so both are free");
  } finally {
    end();
  }
});

void test("a set Undo can still bring back makes room for one application, not for each that asks", () => {
  const { tabs, waiting, held, turn, end } = browser(11_200);
  try {
    const all = Array.from({ length: MOST_KEPT + 1 }, (_, at) => at + 1);
    for (const application of all) {
      waiting.add(application);
      turn(application);
    }
    assert.equal(tabs.room(20), false);
    // Its minute runs, so no other turn takes the set it left.
    tabOwners.leaveOwner(1);
    held.add(11_200);
    assert.equal(tabs.room(20), true);
    waiting.add(20);
    assert.equal(turn(20), 11_206);
    assert.equal(tabs.room(21), false, "as many forms wait again as the app keeps");
    // Tabs that stay for a phone are still there for the next turn of their own application.
    waiting.delete(2);
    held.add(11_201);
    waiting.add(30);
    turn(30);
    assert.deepEqual([tabs.room(21), tabs.room(2)], [false, true]);
    // With the minute over the next turn can have the set.
    held.clear();
    assert.equal(tabs.room(21), true);
    assert.equal(turn(21), 11_200);
  } finally {
    end();
  }
});
