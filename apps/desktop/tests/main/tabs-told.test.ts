// What a set of tabs tells of its pages, and which of them keep it from another application
// (ARCHITECTURE §4.1).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { forgetStarted, markStarted } from "@applycalm/browser-engine/page-started";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import {
  formsBegun,
  holdsMore,
  leftEmpty,
  looksIn,
  ownOnShow,
  ownPages,
  type States,
  tabTells,
  withPages,
} from "../../src/main/tabs-told.ts";

// Made-up data only (AGENTS.md, rule 8).
const [AGENTS, OPENED] = [8901, 8902];
const PAGE = "https://jobs.example/apply";
afterEach(() => {
  for (const id of [AGENTS, OPENED]) tabOwners.forget(id);
});

const tab = { page: { id: AGENTS }, discard: () => undefined };
type Tab = typeof tab;

/** What the set tells while it holds `ids`, with the one at `shown` on show. */
const state = (ids: readonly number[], shown = 0) => ({
  address: PAGE,
  title: "",
  canGoBack: false,
  canGoForward: false,
  loading: false,
  tabs: ids.map((id) => ({ id, address: PAGE, title: "", visit: 1 })),
  shown,
  look: "system" as const,
});

void test("a page that closes is told once, and one that opens or changes is not", () => {
  const states: States<Tab> = new Map();
  const heard: string[] = [];
  const { told, close } = tabTells<Tab, null>(
    states,
    { turned: () => undefined, pageClosed: () => heard.push("closed") },
    () => undefined,
  );
  const tells = (...ids: number[]) => told(tab, { state: state(ids), page: null });
  tells(AGENTS);
  tells(AGENTS, OPENED);
  tells(AGENTS, OPENED);
  assert.deepEqual(heard, []);
  tells(AGENTS);
  tells(AGENTS);
  assert.deepEqual(heard, ["closed"]);
  close(tab);
  assert.equal(states.size, 0);
});

void test("a site card's page keeps the tabs once the person used it, until its application left work", () => {
  const states: States<Tab> = new Map([[tab, state([AGENTS, OPENED])]]);
  const looks = () => looksIn(states)(tab);
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.bindSource(OPENED, 1);
  tabOwners.markAsked(OPENED, { application: 1, address: PAGE });
  assert.equal(looks(), false, "it is not on show, and nothing was pressed there");
  tabOwners.personUsed(OPENED);
  assert.equal(looks(), true);
  tabOwners.leaveOwner(1);
  assert.equal(looks(), false);
});

void test("the page the agent's own tab shows for a site card keeps it too, once the person used it", () => {
  const states: States<Tab> = new Map([[tab, state([AGENTS])]]);
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.markAsked(AGENTS, { application: 1, address: PAGE });
  tabOwners.personUsed(AGENTS);
  assert.equal(looksIn(states)(tab), true);
  tabOwners.bindPrimary(AGENTS, 1);
  assert.equal(looksIn(states)(tab), false, "a turn took it again");
});

void test("a form the person opened again and wrote in keeps its tab from another application", () => {
  const states: States<Tab> = new Map([[tab, state([AGENTS])]]);
  const looks = () => looksIn(states)(tab);
  tabOwners.bindPersons(AGENTS, 1);
  tabOwners.markAsked(AGENTS, { application: 1, address: PAGE });
  assert.equal(looks(), false, "nothing was pressed there");
  tabOwners.personUsed(AGENTS);
  assert.equal(looks(), true);
  tabOwners.movesOn(AGENTS);
  assert.equal(looks(), false, "they went to another address");
});

void test("an application has no page left once its last tab beside the empty one closed", () => {
  const states: States<Tab> = new Map();
  const left: (number | undefined)[] = [];
  const { told } = tabTells<Tab, null>(
    states,
    { turned: () => undefined, pageClosed: (application) => void left.push(application) },
    () => undefined,
  );
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.inheritChild(AGENTS, OPENED);
  told(tab, { state: state([AGENTS, OPENED]), page: null });
  told(tab, { state: { ...state([AGENTS, OPENED], 1), emptied: true }, page: null });
  assert.deepEqual(left, [undefined], "the person may have typed in the other one");
  // The page can go a moment before the owners hear of it.
  told(tab, { state: { ...state([AGENTS]), emptied: true }, page: null });
  assert.deepEqual(left, [undefined, 1]);
  told(tab, { state: state([AGENTS]), page: null });
  assert.equal(leftEmpty(states, tab), undefined, "a page is open there again");
});

void test("a page that moved on may leave room, and one that only changed does not", () => {
  const states: States<Tab> = new Map();
  let heard = 0;
  const { told } = tabTells<Tab, null>(
    states,
    { turned: () => undefined, pageClosed: () => (heard += 1) },
    () => undefined,
  );
  const shows = (visit: number, title = "") => {
    const now = state([AGENTS]);
    const tabs = now.tabs.map((one) => ({ ...one, visit, title }));
    told(tab, { state: { ...now, tabs }, page: null });
  };
  shows(1);
  shows(1, "Apply");
  assert.equal(heard, 0);
  shows(2);
  assert.equal(heard, 1);
});

void test("a phone hears of no first tab whose page the person closed", () => {
  const both = state([AGENTS, OPENED], 1);
  assert.equal(withPages(both), both);
  const { tabs, shown } = withPages({ ...both, emptied: true });
  assert.deepEqual([tabs.map(({ id }) => id), tabs[shown]?.id], [[OPENED], OPENED]);
  const alone = withPages({ ...state([AGENTS]), emptied: true });
  assert.deepEqual([alone.tabs, alone.tabs[alone.shown]], [[], undefined]);
});

void test("a phone hears of no tab the person opened until it has a page", () => {
  const now = state([AGENTS, OPENED, 8903], 2);
  const tabs = now.tabs.map((one) => (one.id === OPENED ? { ...one, address: "" } : one));
  const seen = withPages({ ...now, tabs });
  assert.deepEqual(
    [seen.tabs.map(({ id }) => id), seen.tabs[seen.shown]?.id],
    [[AGENTS, 8903], 8903],
  );
  const empty = withPages({ ...now, tabs, shown: 1 });
  assert.equal(empty.tabs[empty.shown], undefined, "the one on show is the empty one");
});

void test("a page in a tab the person opened keeps the set, and an empty tab does not", () => {
  const empty = { id: OPENED, address: "", title: "", visit: 0 };
  const both = state([AGENTS, OPENED], 1);
  const [first] = both.tabs;
  assert.ok(first);
  const blank = { ...both, address: "", tabs: [first, empty] };
  const states: States<Tab> = new Map([[tab, blank]]);
  const keeps = () => [ownPages(states, tab), holdsMore(states, tab)];
  tabOwners.bindPrimary(AGENTS, 1);
  tabOwners.inheritChild(AGENTS, OPENED);
  states.set(tab, both);
  assert.deepEqual(
    [keeps(), ownOnShow(states, tab)],
    [[false, true], false],
    "a page opened this one",
  );
  tabOwners.markOwn(OPENED);
  assert.deepEqual([keeps(), ownOnShow(states, tab)], [[true, true], true]);
  states.set(tab, blank);
  assert.deepEqual(keeps(), [false, false]);
  states.set(tab, { ...blank, shown: 0, tabs: [first, { ...empty, loading: true }] });
  assert.deepEqual(keeps(), [true, true], "its page is on the way, behind the one on show");
  states.set(tab, { ...blank, shown: 0, tabs: [first, { ...empty, failed: true }] });
  assert.deepEqual(keeps(), [true, true], "its page did not open, and the person can ask again");
  states.set(tab, { ...both, shown: 0 });
  assert.deepEqual([keeps(), ownOnShow(states, tab)], [[true, true], false]);
  tabOwners.leaveOwner(1);
  assert.equal(ownPages(states, tab), false, "an archived application's page waits for nobody");
});

void test("each page someone began a form on counts, but none its application left work with", () => {
  const states: States<Tab> = new Map([[tab, state([AGENTS, OPENED])]]);
  const count = formsBegun(states);
  const history = { getAllEntries: () => [{ url: PAGE }], getActiveIndex: () => 0 };
  const pages = [AGENTS, OPENED].map((id) => ({ id, navigationHistory: history }));
  assert.equal(count(), 0, "a page only looked at has nothing to lose");
  for (const page of pages) markStarted(page);
  assert.equal(count(), 2, "two of one set, and nobody has either");
  tabOwners.bindPrimary(AGENTS, 1);
  assert.equal(count(), 2);
  tabOwners.leaveOwner(1);
  assert.equal(count(), 1, "the page of an application that was sent waits for nobody");
  const moved = state([AGENTS, OPENED]);
  states.set(tab, { ...moved, tabs: moved.tabs.map((one) => ({ ...one, visit: 2 })) });
  assert.equal(count(), 2, "a form begun on another page of that tab does");
  for (const page of pages) forgetStarted(page);
  assert.equal(count(), 0);
});
