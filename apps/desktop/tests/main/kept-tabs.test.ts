// The tabs the browser keeps for the applications whose page waits for the person, and those it
// gives the agent's next turn (ARCHITECTURE §4.1).
import assert from "node:assert/strict";
import { test } from "node:test";
import { forgetStarted, markStarted } from "@applycalm/browser-engine/page-started";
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
  /** The application whose page each tab shows. */
  const shows = new Map<number, number>();
  /** The browser profile of each application that is not in the first one. */
  const profiles = new Map<number | undefined, string>();
  const closed: number[] = [];
  /** The first pages beside which the person looks at another one. */
  const looked = new Set<number>();
  /** Which application each first page was given to, in order. */
  const given: [number, number | undefined][] = [];
  let made = 0;
  const tabs = keptTabs(
    {
      open: (profile) => ({ profile, page: pageOf(first + (made += 1) - 1) }),
      close: ({ page }) => {
        closed.push(page.id);
        tabOwners.forget(page.id);
      },
      profileOf: (application) => profiles.get(application) ?? "1",
      alone: ({ page }) => !popups.has(page.id),
      looked: ({ page }) => looked.has(page.id),
      given: ({ page }, application) => void given.push([page.id, application]),
    },
    (application) => waiting.has(application),
    ({ id }) => (popups.get(id) ?? []).map(pageOf),
    ({ id }) => shows.get(id),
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
  return { tabs, waiting, popups, looked, given, shows, profiles, closed, turn, end };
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

/** A page with one document, as the engine reads it. */
const document = (id: number) => ({
  id,
  navigationHistory: {
    getAllEntries: () => [{ url: "https://orchard-lane.example/apply" }],
    getActiveIndex: () => 0,
  },
});

void test("a form begun on a new application keeps its tabs while it shows, and no left one's does", () => {
  const { tabs, turn, end } = browser(9970);
  try {
    const { id } = tabs.persons(undefined).page;
    markStarted(document(id));
    assert.notEqual(turn(1), id, "the turn would load over what they typed");
    assert.equal(tabs.waiting(1), 1);
    // The page moved on or closed, so the place is free again.
    forgetStarted(document(id));
    assert.equal(tabs.waiting(1), 0);
    // An archived application's form waits for nobody.
    const left = tabs.persons(2).page.id;
    markStarted(document(left));
    tabOwners.leaveOwner(2);
    assert.equal(tabs.waiting(1), 0);
    forgetStarted(document(left));
  } finally {
    end();
  }
});

void test("who gets tabs, by a turn or by the person, is told so the pages of the one before close", () => {
  const { tabs, given, turn, end } = browser(9950);
  try {
    turn(1);
    tabOwners.leaveOwner(1);
    turn(2);
    tabs.persons(3);
    tabs.persons(3);
    assert.deepEqual(given, [
      [9950, 1],
      [9950, 2],
      [9951, 3],
    ]);
  } finally {
    end();
  }
});

void test("tabs of nobody's, which the person opens a page in, are told so too", () => {
  const { tabs, given, shows, turn, end } = browser(9970);
  try {
    turn(1);
    shows.set(9970, 1);
    tabOwners.leaveOwner(1);
    assert.equal(tabs.persons(1).page.id, 9970);
    assert.equal(tabs.persons(undefined).page.id, 9971);
    assert.equal(tabs.persons(undefined).page.id, 9971);
    assert.deepEqual(given, [
      [9970, 1],
      [9970, 1],
      [9971, undefined],
      [9971, undefined],
    ]);
  } finally {
    end();
  }
});

void test("a page the person opens in an archived application with none left stays in the tabs on show", () => {
  const { tabs, turn, end } = browser(10_450);
  try {
    turn(1);
    tabOwners.leaveOwner(1);
    // They closed its first page, so nothing there says whose the tabs are.
    const [shown] = tabs.all();
    assert.equal(tabs.persons(1, shown), shown);
    turn(2);
    assert.notEqual(tabs.persons(1, shown), shown, "another one has them by now");
  } finally {
    end();
  }
});

void test("the tabs an application left never come back under a new one, whose form there stays", () => {
  const { tabs, turn, end } = browser(10_400);
  try {
    // Its first page is closed, so the tab shows nobody's page.
    turn(1);
    tabOwners.leaveOwner(1);
    assert.equal(tabs.onShow(undefined), undefined, "what was typed beside it would show");
    const { id } = tabs.persons(undefined).page;
    markStarted(document(id));
    assert.equal(turn(2), 10_400, "the turn takes the tab that was left");
    assert.notEqual(turn(3), id);
    assert.equal(tabs.waiting(3), 1, "the form begun there waits for the person");
    forgetStarted(document(id));
  } finally {
    end();
  }
});

void test("a page the person looks at keeps its tabs from another application's turn", () => {
  const { tabs, looked, turn, end } = browser(9900);
  try {
    assert.equal(turn(1), 9900);
    looked.add(9900);
    assert.equal(turn(2), 9901);
    assert.equal(tabs.of(1)?.page.id, 9900);
    assert.equal(turn(1), 9900, "its own turn works there all the same");
    looked.delete(9900);
    assert.equal(turn(2), 9901);
    assert.equal(turn(3), 9901);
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
    // While one of them works, one page less waits for the person.
    assert.deepEqual([tabs.waiting(undefined), tabs.waiting(1)], [MOST_KEPT + 1, MOST_KEPT]);
    assert.equal(tabs.room(1), true, "an application with tabs of its own has them");
    // The line names them, so the person knows which one to finish.
    assert.deepEqual(tabs.holders(undefined), all);
    assert.deepEqual(tabs.holders(1), all.slice(1));
    waiting.delete(3);
    assert.equal(tabs.room(99), true);
    assert.equal(tabs.waiting(undefined), MOST_KEPT);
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

void test("the pane shows an application its own tabs, and nothing where it has none", () => {
  const { tabs, waiting, shows, turn, end } = browser(9400);
  const shown = (application?: number) => tabs.onShow(application)?.page.id;
  try {
    assert.equal(shown(1), undefined, "no tab is made to be shown");
    turn(1);
    assert.equal(shown(1), 9400, "its first turn's tab shows before its page opens");
    shows.set(9400, 1);
    assert.deepEqual([shown(1), shown(2), shown()], [9400, undefined, undefined]);
    waiting.add(1);
    turn(2);
    shows.set(9401, 2);
    assert.deepEqual([shown(1), shown(2)], [9400, 9401]);
    // The next turn has the tab, but its page is still the one before's until it opens its own.
    turn(3);
    assert.deepEqual([shown(2), shown(3)], [undefined, undefined]);
    shows.set(9401, 3);
    assert.equal(shown(3), 9401);
  } finally {
    end();
  }
});

void test("an application that left work keeps its page on show until another has the tab", () => {
  const { tabs, shows, turn, end } = browser(9500);
  const shown = (application?: number) => tabs.onShow(application)?.page.id;
  try {
    turn(1);
    shows.set(9500, 1);
    tabOwners.leaveOwner(1);
    assert.deepEqual([shown(1), shown(2), shown()], [9500, undefined, undefined]);
    // The person goes on from there to a page of their own, which is no application's.
    shows.delete(9500);
    assert.equal(tabs.onShow(1, tabs.all()[0])?.page.id, 9500);
    turn(2);
    assert.equal(tabs.onShow(1, tabs.all()[0]), undefined);
    // The other one opened no page of its own there, and left what the person opened beside it.
    shows.set(9500, 1);
    tabOwners.leaveOwner(2);
    assert.equal(shown(1), undefined, "a page of the other one would show too");
  } finally {
    end();
  }
});

void test("a page the person opens takes no tab the agent or another application has", () => {
  const { tabs, shows, turn, end } = browser(9600);
  const opens = (application?: number) => tabs.persons(application).page.id;
  try {
    assert.equal(opens(), 9600);
    assert.equal(opens(), 9600, "a new application's page stays in its tab");
    assert.equal(turn(1), 9600, "which the first turn then takes, as it did before");
    shows.set(9600, 1);
    assert.deepEqual([opens(1), opens(2), opens()], [9600, 9601, 9602]);
    assert.equal(tabOwners.ownerOf(9601), 2, "so a form there is on its own line");
    assert.equal(tabOwners.turnOf(9601), undefined, "though no turn of it had the tab");
    assert.equal(tabs.agents().page.id, 9600);
    for (let id = 3; tabs.all().length <= MOST_KEPT; id += 1) opens(id);
    // At the most the app keeps, it takes a tab no page needs, but never the agent's.
    assert.equal(opens(99), 9601);
    assert.equal(tabs.all().length, MOST_KEPT + 1);
    // A new application has nothing to bind such a tab to, so it would not show there.
    tabOwners.bindPrimary(9602, 98);
    shows.set(9602, 98);
    const made = opens();
    assert.equal(tabs.onShow(undefined)?.page.id, made);
  } finally {
    end();
  }
});

void test("a turn that takes a tab of nobody has it at once", () => {
  const { tabs, end } = browser(9700);
  try {
    tabs.persons(undefined);
    tabs.take(1);
    assert.equal(tabOwners.ownerOf(9700), 1);
    assert.equal(tabs.onShow(undefined), undefined, "so no move of the person's there reaches it");
  } finally {
    end();
  }
});

void test("Hand back gives only the page the pane shows with its application open", () => {
  const { tabs, shows, turn, end } = browser(9800);
  const given = (application: number, shown?: ReturnType<typeof tabs.agents>) =>
    tabs.given(application, shown)?.id;
  try {
    tabs.persons(1);
    shows.set(9800, 1);
    assert.equal(given(1), 9800, "the page the person opened there");
    assert.equal(given(2), undefined, "which is in sight in no other application");
    assert.equal(turn(2), 9800, "also where the next turn takes that tab");
    assert.equal(given(2), undefined, "and still shows the page of the one before");
    const nobodys = tabs.persons(undefined);
    assert.equal(given(3), undefined);
    assert.equal(tabOwners.ownerOf(nobodys.page.id), undefined, "a page not given stays nobody's");
    // The pane keeps a page of nobody's on show, as once its application left work.
    assert.equal(given(3, nobodys), 9801);
    assert.equal(tabOwners.turnOf(9801), undefined, "the person alone used it so far");
    assert.equal(turn(3), 9801, "and the turn works in the tab it was given");
    assert.equal(given(4, nobodys), undefined);
  } finally {
    end();
  }
});

void test("a tab stays in its browser profile, so an application in another one never gets it", () => {
  const { tabs, waiting, shows, profiles, turn, end } = browser(9900);
  try {
    profiles.set(2, "work");
    profiles.set(4, "work");
    assert.deepEqual([turn(1), turn(2), turn(3), turn(4)], [9900, 9901, 9900, 9901]);
    assert.deepEqual(
      tabs.all().map(({ profile }) => profile),
      ["1", "work"],
    );
    waiting.add(4);
    assert.equal(tabs.persons(2).page.id, 9902);
    assert.equal(tabs.persons(undefined).page.id, 9903);
    // The person gives the application another profile, which takes its tabs from it.
    shows.set(9901, 4);
    assert.equal(tabs.onShow(4)?.page.id, 9901);
    profiles.set(4, "1");
    assert.equal(tabs.onShow(4), undefined);
    assert.equal(tabs.onShow(undefined, tabs.all()[1]), tabs.all()[3], "nor does a new one's stay");
  } finally {
    end();
  }
});

void test("at the most the app keeps, a tab no page needs makes way for one in another profile", () => {
  const { tabs, waiting, popups, profiles, closed, turn, end } = browser(10_000);
  try {
    const all = Array.from({ length: MOST_KEPT + 1 }, (_, at) => at + 1);
    for (const application of all) {
      waiting.add(application);
      turn(application);
    }
    profiles.set(99, "work");
    assert.equal(tabs.room(99), false);
    waiting.delete(2);
    // A page opened from there waits for the person still.
    popups.set(10_001, [10_050]);
    tabOwners.bindPersons(10_050, 3);
    assert.equal(tabs.room(99), false);
    popups.delete(10_001);
    assert.equal(tabs.room(99), true);
    assert.equal(turn(99), 10_006);
    assert.deepEqual([closed, tabs.all().length], [[10_001], MOST_KEPT + 1]);
    // The agent's own tab makes way for its next turn's, but never for a page the person opens.
    profiles.set(100, "third");
    assert.equal(tabs.persons(100).page.id, 10_007);
    assert.equal(closed.length, 1);
    waiting.add(100);
    profiles.set(101, "third");
    assert.equal(turn(101), 10_008);
    assert.deepEqual(closed, [10_001, 10_006]);
  } finally {
    end();
    tabOwners.forget(10_050);
  }
});

void test("tabs with a page opened from the first one make way for none, even past the most", () => {
  const { tabs, popups, profiles, closed, turn, end } = browser(10_200);
  try {
    for (const application of [1, 2, 3, 4, 5, 6]) {
      profiles.set(application, `profile ${application}`);
      turn(application);
    }
    // Nothing the guard held waits in any of them, but the person may have typed in these.
    for (const id of [10_200, 10_201, 10_202, 10_203, 10_204, 10_205]) popups.set(id, [id + 50]);
    profiles.set(7, "work");
    assert.equal(tabs.persons(7).page.id, 10_206, "for a page the person opens");
    profiles.set(8, "third");
    popups.set(10_206, [10_256]);
    assert.equal(turn(8), 10_207, "nor for the agent's next turn");
    assert.deepEqual([closed, tabs.all().length], [[], MOST_KEPT + 3]);
    popups.delete(10_201);
    profiles.set(9, "fourth");
    assert.equal(tabs.persons(9).page.id, 10_208);
    assert.deepEqual(closed, [10_201], "once that page closed, its tab does");
  } finally {
    end();
  }
});

void test("the tabs of a profile the person removed close, the agent's too", () => {
  const { tabs, profiles, closed, turn, end } = browser(10_100);
  try {
    turn(1);
    profiles.set(2, "work");
    turn(2);
    tabs.leave("work");
    assert.deepEqual([closed, tabs.made(), tabs.agentTabs()], [[10_101], undefined, []]);
    assert.equal(tabs.agents().page.id, 10_102);
    assert.deepEqual(
      tabs.all().map(({ profile }) => profile),
      ["1", "1"],
    );
  } finally {
    end();
  }
});
