// The page a person used in an application that left work, as by an archive, while Undo can bring
// the application back (ARCHITECTURE §4.5).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  closeOtherSources,
  closeOver,
  closeOwn,
  heldIn,
} from "@applycalm/browser-engine/child-tabs";
import { forgetStarted, markStarted } from "@applycalm/browser-engine/page-started";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import {
  closeLeft,
  frees,
  leftNow,
  heldFor,
  undoing,
  UNDO_MS,
  undoPages,
} from "../../src/main/undo-pages.ts";

// Made-up data only (AGENTS.md, rule 8).
const [FIRST, OPENED, PLUS, WINDOW] = [8951, 8952, 8953, 8954];
const PAGE = "https://jobs.example/apply";
/** The page of tab `id`, as the engine reads its history. */
const document = (id: number) => ({
  id,
  navigationHistory: {
    getAllEntries: () => [{ url: PAGE }],
    getActiveIndex: () => 0,
  },
});
const ends: (() => void)[] = [];
afterEach(() => {
  for (const id of [PLUS, WINDOW]) forgetStarted(document(id));
  for (const id of [FIRST, OPENED, PLUS, WINDOW]) tabOwners.forget(id);
  for (const end of ends.splice(0)) end();
});

/** Application 1 with the page of its site card open, `used` by the person or only looked at. */
function browser(used = true) {
  tabOwners.bindPrimary(FIRST, 1);
  tabOwners.bindSource(OPENED, 1);
  tabOwners.markAsked(OPENED, { application: 1, address: PAGE });
  if (used) tabOwners.personUsed(OPENED);
  return browserOf([FIRST, OPENED]);
}

/** Application 1 with a page in a tab the person opened, and a window a page of its first tab did. */
function besides() {
  tabOwners.bindPrimary(FIRST, 1);
  for (const id of [PLUS, WINDOW]) tabOwners.inheritChild(FIRST, id);
  tabOwners.markOwn(PLUS);
  return browserOf([FIRST, PLUS, WINDOW]);
}

/** One set of tabs that holds the pages `ids`, with application 1 open. */
function browserOf(ids: readonly number[]) {
  const closed: number[] = [];
  const close = (id: number) => {
    if (!closed.includes(id)) closed.push(id);
  };
  const pages = ids.map((id) => ({ id, close: () => close(id) }));
  /** The page a phone holds. */
  const phone: { holds?: number } = {};
  const held = () =>
    heldIn({
      sized:
        phone.holds === undefined
          ? undefined
          : {
              page: phone.holds,
              phone: { width: 390, height: 700 },
              before: { x: 0, y: 0, width: 1024, height: 768 },
            },
    });
  const tab = {
    page: { id: FIRST },
    closeOtherSources: (application?: number, stays?: (id: number) => boolean) =>
      void closeOtherSources(pages, application, (id) => held()(id) || stays?.(id) === true),
    closeOver: (application: number | undefined, stays: (id: number) => boolean) =>
      void closeOver(pages, application, (id) => held()(id) || stays(id)),
  };
  /** The set passes to `application`. */
  const passes = (application: number) => {
    tabOwners.bindPrimary(FIRST, application);
    void closeOtherSources(pages, application, held());
    void closeOwn(pages, application, held());
  };
  let [open, at]: (number | undefined)[] = [1, 1];
  const tidied = { times: 0 };
  const freed = { times: 0 };
  const names = pages.map(({ id }) => ({ id, address: PAGE, title: "", visit: 1 }));
  const browserNow = {
    window: { isDestroyed: () => false, once: (_: string, end: () => void) => ends.push(end) },
    tabs: { all: () => [tab], tidy: () => void (tidied.times += 1) },
    states: new Map([[tab, { tabs: names }]]),
    open: () => open,
    at: () => at,
    now: () => tab,
    pageClosed: () => void (freed.times += 1),
  };
  const went = undoPages(browserNow);
  /** The person goes to the page of `application`, or to one of none, which can be `beside` theirs. */
  const goes = (application?: number, beside = false) => {
    open = application;
    if (!beside) at = application;
    went();
  };
  return { ...browserNow, tab, phone, closed, tidied, freed, goes, passes };
}

void test("a page used in an archived application stays for a minute as the person goes elsewhere", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes } = browser();
  goes(undefined);
  assert.deepEqual(closed, [], "its application is at work");
  tabOwners.leaveOwner(1);
  goes(undefined);
  goes(2);
  t.mock.timers.tick(UNDO_MS - 1);
  assert.deepEqual(closed, [], "Undo can bring the application back");
  t.mock.timers.tick(1);
  assert.deepEqual(closed, [OPENED]);
});

void test("a page of an application that came back stays, and so does one the person looks at", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes } = browser();
  tabOwners.leaveOwner(1);
  goes(undefined);
  tabOwners.returnOwner(1);
  t.mock.timers.tick(UNDO_MS);
  goes(2);
  assert.deepEqual(closed, []);
  tabOwners.leaveOwner(1);
  goes(1);
  t.mock.timers.tick(UNDO_MS);
  assert.deepEqual(closed, [], "the archived application is open");
  goes(undefined);
  assert.deepEqual(closed, [OPENED], "its minute was over before");
});

void test("a page they only looked at, or whose posting closed, goes at once", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const looked = browser(false);
  tabOwners.leaveOwner(1);
  looked.goes(undefined);
  assert.deepEqual(looked.closed, [OPENED]);
  const settled = browser();
  tabOwners.forgetOwner(1);
  settled.goes(undefined);
  assert.deepEqual(settled.closed, [OPENED]);
});

void test("a second archive after Undo has a minute of its own", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes } = browser();
  tabOwners.leaveOwner(1);
  goes(undefined);
  tabOwners.returnOwner(1);
  t.mock.timers.tick(UNDO_MS - 1000);
  tabOwners.leaveOwner(1);
  goes(2);
  t.mock.timers.tick(UNDO_MS - 1);
  assert.deepEqual(closed, [], "the second Undo is offered still");
  t.mock.timers.tick(1);
  assert.deepEqual(closed, [OPENED]);
});

void test("another application that takes the tabs and leaves them has a minute of its own", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes } = browser();
  tabOwners.leaveOwner(1);
  goes(undefined);
  t.mock.timers.tick(UNDO_MS - 1000);
  tabOwners.bindPrimary(FIRST, 2);
  tabOwners.bindSource(OPENED, 2);
  tabOwners.markAsked(OPENED, { application: 2, address: PAGE });
  tabOwners.leaveOwner(2);
  goes(undefined);
  t.mock.timers.tick(UNDO_MS - 1);
  assert.deepEqual(closed, []);
  t.mock.timers.tick(1);
  assert.deepEqual(closed, [OPENED]);
});

void test("the end of the minute says that tabs are free, also where no page closes", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, freed } = browserOf([FIRST]);
  tabOwners.bindPrimary(FIRST, 1);
  tabOwners.leaveOwner(1);
  t.mock.timers.tick(UNDO_MS - 1);
  assert.equal(freed.times, 0);
  t.mock.timers.tick(1);
  assert.deepEqual([closed, freed.times], [[], 1]);
});

void test("a phone that lets a page go says that tabs are free, unless the window is gone", () => {
  const browserNow = browserOf([FIRST]);
  frees(browserNow);
  assert.deepEqual([browserNow.tidied.times, browserNow.freed.times], [1, 1]);
  frees({ ...browserNow, window: { isDestroyed: () => true } });
  assert.deepEqual([browserNow.tidied.times, browserNow.freed.times], [1, 1]);
});

void test("tabs that wait for nobody are looked at as an application leaves and as its minute ends", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { tab, tidied } = browser();
  assert.equal(leftNow(tab), false);
  tabOwners.leaveOwner(1);
  assert.equal(tidied.times, 1);
  assert.equal(leftNow(tab), true, "Undo is offered, also of a page nobody typed in");
  t.mock.timers.tick(UNDO_MS);
  assert.equal(leftNow(tab), false);
  assert.equal(tidied.times, 2);
});

void test("the minute starts with the archive, also one from the sidebar or a phone", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes } = browser();
  goes(2);
  tabOwners.leaveOwner(1);
  t.mock.timers.tick(UNDO_MS);
  assert.deepEqual(closed, [OPENED], "though the person stays where they are");
});

void test("a page a phone holds as the minute ends closes once the phone lets it go", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { phone, closed, goes, ...now } = browser();
  goes(undefined);
  phone.holds = OPENED;
  tabOwners.leaveOwner(1);
  t.mock.timers.tick(UNDO_MS);
  assert.deepEqual(closed, []);
  delete phone.holds;
  closeLeft(now);
  assert.deepEqual(closed, [OPENED]);
});

void test("Undo can bring back what was typed for a minute, and only after an archive", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { states, tab } = browser();
  const can = (undoes = true) => undoing(states, () => undoes, tab);
  assert.equal(can(), false, "it is at work");
  tabOwners.leaveOwner(1);
  assert.deepEqual([can(), can(false)], [true, false]);
  t.mock.timers.tick(UNDO_MS);
  assert.equal(can(), false);
  tabOwners.forget(OPENED);
  tabOwners.returnOwner(1);
  tabOwners.leaveOwner(1);
  assert.equal(can(), false, "nothing was typed there");
});

void test("the page of an application whose posting closed goes within the minute too", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes } = browser();
  goes(2);
  tabOwners.leaveOwner(1);
  tabOwners.forgetOwner(1);
  t.mock.timers.tick(UNDO_MS);
  assert.deepEqual(closed, [OPENED], "though the person stays where they are");
});

void test("the tabs the person opened and the windows of an archived application close a minute after it", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes, states, tab } = besides();
  goes(2);
  assert.deepEqual(closed, [], "its application is at work");
  tabOwners.leaveOwner(1);
  goes(undefined);
  t.mock.timers.tick(UNDO_MS - 1);
  assert.deepEqual(closed, [], "Undo can bring the application back");
  assert.equal(
    undoing(states, () => true, tab),
    true,
    "another application takes other tabs while it can",
  );
  t.mock.timers.tick(1);
  assert.deepEqual(closed, [PLUS, WINDOW]);
});

void test("a tab the person typed in stays until they go to another application, whatever page of the app is open", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes, states, tab } = besides();
  for (const id of [PLUS, WINDOW]) markStarted(document(id));
  tabOwners.leaveOwner(1);
  goes(undefined, true);
  t.mock.timers.tick(UNDO_MS);
  const holds = (at: number, by: number) => heldFor(states, { at, by }, tab);
  // Its own next turn may have them.
  assert.deepEqual([closed, holds(1, 2), holds(2, 2), holds(1, 1)], [[WINDOW], true, false, false]);
  goes(2);
  assert.deepEqual(closed, [WINDOW, PLUS]);
});

void test("those of an application that Undo brought back stay, and so do those the person looks at", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes } = besides();
  tabOwners.leaveOwner(1);
  goes(2);
  tabOwners.returnOwner(1);
  t.mock.timers.tick(UNDO_MS);
  assert.deepEqual(closed, []);
  goes(1);
  tabOwners.leaveOwner(1);
  t.mock.timers.tick(UNDO_MS);
  assert.deepEqual(closed, [], "the archived application is open");
  goes(undefined);
  assert.deepEqual(closed, [PLUS, WINDOW]);
});

void test("a tab a phone holds as the minute ends closes once the phone lets it go", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { phone, closed, goes, ...now } = besides();
  goes(undefined);
  phone.holds = PLUS;
  tabOwners.leaveOwner(1);
  t.mock.timers.tick(UNDO_MS);
  assert.deepEqual(closed, [WINDOW]);
  delete phone.holds;
  closeLeft(now);
  assert.deepEqual(closed, [WINDOW, PLUS]);
});

void test("a window with something typed, of an application that left work, closes also beside the page of another one", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes } = besides();
  tabOwners.forget(PLUS);
  markStarted(document(WINDOW));
  tabOwners.bindPrimary(FIRST, 2);
  goes(2);
  tabOwners.leaveOwner(1);
  t.mock.timers.tick(UNDO_MS - 1);
  assert.deepEqual(closed, []);
  t.mock.timers.tick(1);
  assert.deepEqual(closed, [WINDOW]);
});

void test("what the person types just after an archive that left nothing has the minute of the archive", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes } = browser(false);
  tabOwners.leaveOwner(1);
  tabOwners.personUsed(OPENED);
  goes(undefined);
  t.mock.timers.tick(UNDO_MS - 1);
  assert.deepEqual(closed, []);
  t.mock.timers.tick(1);
  assert.deepEqual(closed, [OPENED]);
});

void test("what the person left in an application whose posting closed has its minute too", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes } = besides();
  goes(2);
  tabOwners.leaveOwner(1);
  tabOwners.forgetOwner(1);
  goes(undefined);
  t.mock.timers.tick(UNDO_MS - 1);
  assert.deepEqual(closed, []);
  t.mock.timers.tick(1);
  assert.deepEqual(closed, [PLUS, WINDOW]);
});

void test("a page only looked at of an application at work stays as anything but the person's going elsewhere has the app look", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes, phone, ...now } = browser(false);
  phone.holds = OPENED;
  goes(2);
  delete phone.holds;
  closeLeft(now);
  tabOwners.bindPrimary(PLUS, 3);
  tabOwners.leaveOwner(3);
  t.mock.timers.tick(UNDO_MS);
  assert.deepEqual(closed, []);
  goes(undefined);
  assert.deepEqual(closed, [OPENED]);
});

void test("a tab opened after an application left work has a minute from its opening, and comes back with it", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  tabOwners.bindPrimary(FIRST, 1);
  const { closed, goes } = browserOf([FIRST, PLUS]);
  // Nothing stands there that Undo would bring back.
  tabOwners.leaveOwner(1);
  t.mock.timers.tick(UNDO_MS);
  tabOwners.inheritChild(FIRST, PLUS);
  tabOwners.markOwn(PLUS);
  goes(2);
  t.mock.timers.tick(UNDO_MS - 1);
  assert.deepEqual(closed, []);
  tabOwners.returnOwner(1);
  t.mock.timers.tick(1);
  goes(undefined);
  assert.deepEqual([closed, tabOwners.ownerOf(PLUS)], [[], 1], "the person moved it back to work");
});

void test("one the person does not go back to closes as its own minute ends", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes } = besides();
  tabOwners.forget(WINDOW);
  tabOwners.leaveOwner(1);
  t.mock.timers.tick(UNDO_MS - 1000);
  tabOwners.inheritChild(FIRST, WINDOW);
  goes(2);
  t.mock.timers.tick(1000);
  assert.deepEqual(closed, [PLUS]);
  t.mock.timers.tick(UNDO_MS - 1000);
  assert.deepEqual(closed, [PLUS, WINDOW]);
});

void test("the page of a site card opened after the archive has a minute from its opening", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  tabOwners.bindPrimary(FIRST, 1);
  tabOwners.leaveOwner(1);
  const { closed, goes } = browserOf([FIRST, OPENED]);
  tabOwners.bindSource(OPENED, 1);
  tabOwners.markAsked(OPENED, { application: 1, address: PAGE });
  tabOwners.personUsed(OPENED);
  goes(undefined);
  t.mock.timers.tick(UNDO_MS - 1);
  assert.deepEqual(closed, []);
  t.mock.timers.tick(1);
  assert.deepEqual(closed, [OPENED]);
});

void test("the page of a site card that stayed as the tabs went to another application closes once nothing holds it", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { phone, closed, goes, passes, ...now } = browser();
  phone.holds = OPENED;
  tabOwners.leaveOwner(1);
  goes(2);
  passes(2);
  assert.deepEqual(closed, []);
  delete phone.holds;
  closeLeft(now);
  assert.deepEqual(closed, [OPENED]);
});
