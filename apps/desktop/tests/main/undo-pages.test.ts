// The page a person used in an application that left work, as by an archive, while Undo can bring
// the application back (ARCHITECTURE §4.5).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { closeOtherSources } from "@applycalm/browser-engine/child-tabs";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { closeLeft, undoing, UNDO_MS, undoPages } from "../../src/main/undo-pages.ts";

// Made-up data only (AGENTS.md, rule 8).
const [FIRST, OPENED] = [8951, 8952];
const PAGE = "https://jobs.example/apply";
const ends: (() => void)[] = [];
afterEach(() => {
  for (const id of [FIRST, OPENED]) tabOwners.forget(id);
  for (const end of ends.splice(0)) end();
});

/** Application 1 with the page of its site card open, `used` by the person or only looked at. */
function browser(used = true) {
  tabOwners.bindPrimary(FIRST, 1);
  tabOwners.bindSource(OPENED, 1);
  tabOwners.markAsked(OPENED, { application: 1, address: PAGE });
  if (used) tabOwners.personUsed(OPENED);
  const closed: number[] = [];
  const pages = [FIRST, OPENED].map((id) => ({ id, close: () => void closed.push(id) }));
  /** The page a phone holds. */
  const phone: { holds?: number } = {};
  const tab = {
    page: { id: FIRST },
    closeOtherSources: (application?: number) =>
      void closeOtherSources(pages, application, phone.holds),
  };
  let open: number | undefined = 1;
  const names = pages.map(({ id }) => ({ id, address: PAGE, title: "", visit: 1 }));
  const browserNow = {
    window: { isDestroyed: () => false, once: (_: string, end: () => void) => ends.push(end) },
    tabs: { all: () => [tab] },
    states: new Map([[tab, { tabs: names }]]),
    open: () => open,
  };
  const went = undoPages(browserNow);
  /** The person goes to the page of `application`, or to one of none. */
  const goes = (application?: number) => {
    open = application;
    went();
  };
  return { ...browserNow, tab, phone, closed, goes };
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
