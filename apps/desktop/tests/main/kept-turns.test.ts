// The tabs each turn at work keeps, whoever else starts or works meanwhile (ARCHITECTURE §4.1).
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { browser, MOST_KEPT } from "./kept-tabs-browser.ts";

void test("a turn's tabs are the first one it took and those opened from it, until it is over", () => {
  const { tabs, waiting, working, popups, turn, end } = browser(9300);
  const turnsIn = (...ids: number[]) => ids.map((id) => tabs.turnIn(id));
  try {
    assert.deepEqual(tabs.turnsTabs(1), []);
    waiting.add(1);
    working.add(1).add(2);
    turn(1);
    turn(2);
    popups.set(9301, [9350]);
    assert.deepEqual([tabs.turnsTabs(1), tabs.turnsTabs(2)], [[9300], [9301, 9350]]);
    assert.deepEqual(turnsIn(9300, 9301, 9350, 9399), [1, 2, 2, undefined]);
    // The tabs of nobody's page that the person opened are no turn's.
    const { id } = tabs.persons(undefined).page;
    assert.equal(tabs.turnIn(id), undefined);
    working.delete(2);
    tabs.turnOver(2);
    assert.deepEqual([tabs.turnsTabs(2), turnsIn(9301, 9350)], [[], [undefined, undefined]]);
    // Before the next turn binds the tab, it is that turn's already.
    working.add(3);
    assert.equal(tabs.take(3).page.id, 9301);
    assert.equal(tabOwners.ownerOf(9301), 2);
    assert.deepEqual([tabs.turnsTabs(2), tabs.turnsTabs(3)], [[], [9301, 9350]]);
    assert.deepEqual(turnsIn(9301, 9350), [3, 3]);
  } finally {
    end();
  }
});

void test("each turn at work keeps the tabs it took, and no other turn or page of the person's gets them", () => {
  const { tabs, waiting, working, turn, end } = browser(11_000);
  try {
    working.add(1);
    assert.equal(turn(1), 11_000);
    working.add(2);
    assert.equal(turn(2), 11_001, "though no form waits in the first one's tab");
    assert.deepEqual([tabs.turnsTabs(1), tabs.turnsTabs(2)], [[11_000], [11_001]]);
    assert.deepEqual([turn(1), turn(2)], [11_000, 11_001], "each goes on in its own");
    for (let id = 3; tabs.all().length <= MOST_KEPT; id += 1) {
      working.add(id);
      turn(id);
    }
    // Past the most the app keeps, one more set is better than a turn's page lost.
    working.add(98);
    assert.equal(turn(98), 11_006);
    assert.equal(tabs.persons(99).page.id, 11_007);
    waiting.add(99);
    // Such a page waits for nobody, so the line has room as before.
    assert.equal(tabs.room(97), true);
    assert.equal(tabs.waiting([]), 1);
    working.delete(1);
    assert.equal(turn(97), 11_000, "once its turn is over, the next one has it");
  } finally {
    end();
  }
});

void test("one set of tabs that is free is room for one turn, of those that start together", () => {
  const { tabs, waiting, working, turn, end } = browser(11_150);
  try {
    // Turns side by side left more forms than the app keeps, and one set that is free.
    const all = Array.from({ length: MOST_KEPT + 3 }, (_, at) => at + 1);
    for (const id of all) {
      working.add(id);
      turn(id);
    }
    working.clear();
    for (const id of all.slice(1)) waiting.add(id);
    assert.deepEqual([tabs.room(20), tabs.room(21)], [true, true]);
    assert.equal(tabs.room(21, [20]), false);
    assert.equal(tabs.room(20, [20]), true, "it starts itself");
    assert.equal(tabs.room(2, [20]), true, "it has tabs of its own");
    // The free set is the first one's own, which starts too.
    assert.equal(tabs.room(20, [1]), false);
    working.add(20);
    assert.equal(turn(20), 11_150);
    assert.equal(tabs.room(21, [20]), false, "which counts once, as it has them now");
  } finally {
    end();
  }
});

void test("the tabs a turn took are no other's before it has bound them", () => {
  const { tabs, working, turn, end } = browser(11_100);
  try {
    turn(1);
    working.add(2);
    assert.equal(tabs.take(2).page.id, 11_100);
    // Hand back of a third takes its tabs before the second one's tools open the page.
    working.add(3);
    assert.equal(tabs.take(3).page.id, 11_101);
    assert.equal(tabs.take(2).page.id, 11_100, "and the second still has its own");
  } finally {
    end();
  }
});

void test("a turn keeps the tabs it took of an application that then starts one too", () => {
  const { tabs, working, turn, end } = browser(11_200);
  try {
    turn(1);
    working.add(2);
    assert.equal(tabs.take(2).page.id, 11_200);
    // The one that had them starts before the other's tools open the page.
    working.add(1);
    assert.equal(turn(1), 11_201);
    assert.deepEqual([tabs.turnIn(11_200), tabs.turnIn(11_201)], [2, 1]);
    assert.equal(tabs.of(1)?.page.id, 11_201, "it has one set of tabs alone");
    assert.equal(tabOwners.ownerOf(11_200), 2);
  } finally {
    end();
  }
});

void test("a page the person opens gets none of the tabs another application's turn took", () => {
  const { tabs, working, turn, end } = browser(11_300);
  try {
    turn(1);
    working.add(2);
    tabs.take(2);
    assert.equal(tabs.persons(1).page.id, 11_301);
    assert.deepEqual([tabs.turnIn(11_300), tabs.of(1)?.page.id], [2, 11_301]);
    // One in the application whose turn took them opens there, as the turn has them already.
    assert.equal(tabs.persons(2).page.id, 11_300);
    assert.equal(tabs.of(2)?.page.id, 11_300);
  } finally {
    end();
  }
});

void test("a form an application holds keeps its tabs its own, whoever's turn starts there", () => {
  const { tabs, working, forms, turn, end } = browser(11_400);
  try {
    turn(1);
    working.add(2);
    assert.equal(tabs.take(2).page.id, 11_400);
    // The page sends it on a timer, before the second one's tools open the tab.
    forms.add(11_400);
    assert.equal(tabs.persons(1).page.id, 11_400);
    assert.equal(tabOwners.ownerOf(11_400), 1, "so its Send it still works");
  } finally {
    end();
  }
});

void test("a turn gets other tabs than those another one starts in, though its form waits there", () => {
  const { tabs, working, forms, turn, end } = browser(11_600);
  try {
    turn(1);
    working.add(2);
    assert.equal(tabs.take(2).page.id, 11_600);
    forms.add(11_600);
    // Its own turn starts too before the second one's tools open the tab.
    working.add(1);
    assert.equal(turn(1), 11_601);
    assert.deepEqual([tabs.turnIn(11_600), tabs.turnIn(11_601)], [2, 1]);
  } finally {
    end();
  }
});

void test("the tabs of the turns at work come on top of those that wait for the person", () => {
  const { tabs, waiting, working, profiles, closed, turn, end } = browser(11_700);
  try {
    for (const id of [1, 2]) {
      working.add(id);
      turn(id);
    }
    const waits = Array.from({ length: MOST_KEPT }, (_, at) => at + 11);
    for (const id of waits) {
      assert.equal(tabs.room(id), true);
      waiting.add(id);
      turn(id);
    }
    assert.equal(tabs.room(3), true, "one more than the most may start, as with one at work");
    waiting.add(3);
    turn(3);
    // Those at work have pages no form waits in, yet nobody else gets them.
    assert.equal(tabs.room(4), false);
    assert.equal(tabs.waiting([1, 2]), MOST_KEPT + 1);
    // One of another profile gets a set of its own, and none at work closes for it.
    profiles.set(4, "2");
    waiting.add(4);
    turn(4);
    assert.deepEqual(closed, []);
    // A turn that took the tabs an application had leaves that one with none.
    waiting.delete(1);
    working.delete(1);
    tabs.turnOver(1);
    assert.equal(tabs.room(5), true);
    working.add(5);
    assert.equal(tabs.take(5).page.id, 11_700);
    assert.equal(tabs.room(1), false);
  } finally {
    end();
  }
});

void test("an application whose profile changed gets no tabs its turn had in the old one", () => {
  const { tabs, working, profiles, turn, end } = browser(11_500);
  try {
    working.add(1);
    turn(1);
    // Its turn is over but for its last steps, so it still has them.
    tabOwners.forgetOwner(1);
    profiles.set(1, "2");
    const { page, profile } = tabs.persons(1);
    assert.deepEqual([page.id, profile], [11_501, "2"]);
    assert.equal(tabs.take(1).page.id, 11_501);
  } finally {
    end();
  }
});

void test("an application that left work finds its tabs again, though the person closed its first page there", () => {
  const { tabs, turn, end } = browser(10_500);
  try {
    turn(1);
    tabOwners.leaveOwner(1);
    // They were in another page of the app meanwhile, so the pane shows no tabs.
    assert.equal(tabs.onShow(1)?.page.id, 10_500);
    assert.deepEqual([tabs.onShow(2), tabs.onShow(undefined)], [undefined, undefined]);
  } finally {
    end();
  }
});

void test("the next turn of an application that left work takes its own tabs back, which no other one gets", () => {
  const { tabs, theirs, held, turn, end } = browser(10_600);
  try {
    /** The turn of application 1 ends, and it leaves work. */
    const leaves = () => {
      tabs.turnOver(1);
      tabOwners.leaveOwner(1);
    };
    turn(1);
    leaves();
    theirs.add(10_600);
    assert.equal(turn(2), 10_601);
    held.add(10_600);
    assert.notEqual(turn(1), 10_600, "a page there is on its way, which a turn would stop");
    leaves();
    held.delete(10_600);
    assert.equal(tabs.take(1).page.id, 10_600);
  } finally {
    end();
  }
});
