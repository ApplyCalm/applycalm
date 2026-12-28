// Which pages the person opened to look at close as they leave their application (ARCHITECTURE §5).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { closeOtherSources, closeOver, closeOwn, heldIn, usedNow } from "../src/child-tabs.ts";
import { way } from "../src/on-their-way.ts";
import { forgetStarted, markStarted } from "../src/page-started.ts";
import { tabOwners } from "../src/tab-owners.ts";

// Made-up data only (AGENTS.md, rule 8).
const [AGENTS, RESULT, OPENED, POPUP] = [8801, 8802, 8803, 8804];
const all = [AGENTS, RESULT, OPENED, POPUP];
afterEach(() => {
  for (const id of all) tabOwners.forget(id);
});

/** The tabs that close once the person leaves application 1 for `next`. */
function closes(next: number | undefined, held?: number) {
  const closed: number[] = [];
  const pages = all.map((id) => ({ id, close: () => void closed.push(id) }));
  assert.deepEqual(
    closeOtherSources(pages, next, (id) => id === held),
    closed,
    "it tells which it closed",
  );
  return closed;
}

/** Application 1 on the agent's tab, with a search result, a site card's page and its window. */
function opens() {
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.bindSource(RESULT, 1);
  tabOwners.bindSource(OPENED, 1);
  tabOwners.markAsked(OPENED, { application: 1, address: "https://jobs.example/apply" });
  tabOwners.inheritChild(OPENED, POPUP);
  for (const id of [RESULT, OPENED, POPUP]) tabOwners.personUsed(id);
}

void test("a page the person used after a site card stays with its application, and a search result closes", () => {
  opens();
  assert.deepEqual(closes(1), []);
  for (const next of [2, undefined]) assert.deepEqual(closes(next), [RESULT]);
  assert.deepEqual(closes(2, RESULT), [], "one a phone holds stays");
});

void test("a page opened from the site card that they only looked at closes", () => {
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.bindSource(OPENED, 1);
  tabOwners.markAsked(OPENED, { application: 1, address: "https://jobs.example/apply" });
  assert.deepEqual(closes(2), [OPENED]);
});

void test("a page opened from the site card closes once its application left work, or its tabs went", () => {
  opens();
  tabOwners.leaveOwner(1);
  assert.deepEqual(closes(1), []);
  assert.deepEqual(closes(undefined), [RESULT, OPENED, POPUP]);
  tabOwners.bindPrimary(AGENTS, 2);
  assert.deepEqual(closes(2), [RESULT, OPENED, POPUP]);
});

const phoneOn = (page: number) => ({
  page,
  phone: { width: 390, height: 700 },
  before: { x: 0, y: 0, width: 1024, height: 768 },
});

/** The page of tab `id`, as the engine reads its history. */
const document = (id: number) => ({
  id,
  navigationHistory: {
    getAllEntries: () => [{ url: "https://jobs.example/apply" }],
    getActiveIndex: () => 0,
  },
});

/** The tabs that close as the set passes to the application `to`. */
function passes(to: number | undefined, held?: number) {
  const closed: number[] = [];
  const pages = all.map((id) => ({ id, close: () => void closed.push(id) }));
  assert.deepEqual(
    closeOwn(pages, to, heldIn({ sized: held === undefined ? undefined : phoneOn(held) })),
    closed,
    "it tells which it closed",
  );
  return closed;
}

void test("the tabs the person opened close as their set passes to another application, and so do the windows its pages opened", () => {
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.inheritChild(AGENTS, POPUP);
  tabOwners.inheritChild(AGENTS, OPENED);
  tabOwners.markOwn(OPENED);
  tabOwners.inheritChild(OPENED, RESULT);
  assert.deepEqual(passes(1), []);
  assert.deepEqual(passes(2), [RESULT, OPENED, POPUP], "with those opened from them");
  // One opened once the application left work is of that application still.
  tabOwners.forget(OPENED);
  tabOwners.leaveOwner(1);
  tabOwners.inheritChild(AGENTS, OPENED);
  tabOwners.markOwn(OPENED);
  assert.deepEqual([tabOwners.ownerOf(OPENED), passes(1)], [undefined, []]);
  assert.deepEqual(passes(undefined), [RESULT, OPENED, POPUP]);
  assert.deepEqual(passes(2, OPENED), [RESULT, POPUP], "one a phone holds stays");
});

/** The same for application 1 and for another one. */
const each = () => [passes(1), passes(2)];

void test("a window that a page of the first tab opened stays as the set passes on only with something typed there", () => {
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.inheritChild(AGENTS, POPUP);
  assert.deepEqual(each(), [[], [POPUP]], "its application is at work");
  tabOwners.leaveOwner(1);
  assert.deepEqual(each(), [[], [POPUP]], "it left work");
  markStarted(document(POPUP));
  assert.deepEqual(each(), [[], []]);
  forgetStarted(document(POPUP));
  assert.deepEqual(each(), [[], [POPUP]]);
});

void test("a page of an application that left stays while a form may follow its file, and then goes", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.inheritChild(AGENTS, POPUP);
  tabOwners.leaveOwner(1);
  // No watch follows a form there, as the tab is no application's.
  way.left({ id: 71, tab: POPUP, pressed: true, at: Date.now() });
  assert.deepEqual(passes(2), []);
  way.over(71);
  assert.deepEqual(passes(2), [], "its file went, and the form itself may follow");
  t.mock.timers.tick(10_000);
  assert.deepEqual(passes(2), [POPUP]);
});

/** The tabs that close as their time is over, with the application `open` in the window. */
function over(open: number | undefined, stays = false) {
  const closed: number[] = [];
  const pages = all.map((id) => ({ id, close: () => void closed.push(id) }));
  closeOver(pages, open, () => stays);
  return closed;
}

void test("a tab whose time is over closes also with something typed there, and none of an application at work does", () => {
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.inheritChild(AGENTS, POPUP);
  markStarted(document(POPUP));
  assert.deepEqual(over(2), []);
  tabOwners.leaveOwner(1);
  assert.deepEqual([over(1), over(2, true), over(2)], [[], [], [POPUP]]);
  forgetStarted(document(POPUP));
});

void test("a window opened before the set had an application is of none, so no pass closes it", () => {
  tabOwners.inheritChild(AGENTS, POPUP);
  tabOwners.bindPrimary(AGENTS, 1);
  assert.deepEqual(each(), [[], []]);
});

void test("a window left beside another application's page goes at the next look, unless something was typed there", () => {
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.inheritChild(AGENTS, POPUP);
  assert.deepEqual(over(3), [], "it stands beside its own application's page");
  tabOwners.bindPrimary(AGENTS, 2);
  assert.deepEqual([over(1), over(2)], [[], [POPUP]]);
  markStarted(document(POPUP));
  assert.deepEqual(over(2), []);
  forgetStarted(document(POPUP));
});

void test("the page on show stays as its time ends while the person types there, or its application works", () => {
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.inheritChild(AGENTS, POPUP);
  const stays = () => [POPUP, OPENED, undefined].map((shown) => usedNow(shown)(POPUP));
  assert.deepEqual(stays(), [true, false, false]);
  tabOwners.leaveOwner(1);
  assert.deepEqual(stays(), [false, false, false], "nothing was typed there");
  markStarted(document(POPUP));
  assert.deepEqual(stays(), [true, false, false]);
  forgetStarted(document(POPUP));
});
