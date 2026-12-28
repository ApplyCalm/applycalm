// The browser beside a look for jobs (ARCHITECTURE §6.6). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TabState } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { findTabs, type ListTab } from "../../src/main/find-tabs.ts";

const LIST = "https://jobs.example.com/search?q=maps";
const OFF = { title: "", canGoBack: false, canGoForward: false, loading: false } as const;

/** Tabs in browser profiles, one of them on show with the list as its page. */
function browser(first: number) {
  const states = new Map<ListTab, TabState>();
  const made: ListTab[] = [];
  const shows = (tab: ListTab, address: string) =>
    states.set(tab, {
      ...OFF,
      address,
      look: "system",
      shown: 0,
      tabs: [{ id: tab.page.id, address, title: "", visit: 1 }],
    });
  const tabIn = (profile: string): ListTab => {
    const page = { id: first + made.length };
    const tab: ListTab = {
      profile,
      page,
      open: async (url) => void shows(tab, url.href),
      openSource: async () => true,
      show: () => undefined,
      close: async () => undefined,
    };
    made.push(tab);
    return tab;
  };
  let picked = "1";
  let shown = tabIn("work");
  shows(shown, LIST);
  const persons = () => made.find(({ profile }) => profile === picked) ?? tabIn(picked);
  const tabs = findTabs({
    tabs: { made: () => made[0], persons },
    now: () => shown,
    onFirst: () => true,
    follow: () => (shown = persons()),
    states,
    personDrives: () => true,
    pageOf: (id) => ({ id, getURL: () => LIST, reload: () => undefined }),
    profiles: {
      of: (application) => (application === undefined ? picked : "own"),
      give: async (_application, profile) => {
        picked = profile;
        return async () => undefined;
      },
    },
  });
  return { tabs, first: shown, shown: () => shown };
}

void test("a list read in an application's tab goes on beside its jobs, in that profile, on show", async () => {
  const { tabs, first, shown } = browser(9600);
  tabOwners.bindPrimary(first.page.id, 7);
  try {
    const held = await tabs.onShow()?.stays();
    assert.notEqual(shown(), first);
    // The page that stays, and not the one that was read.
    assert.equal(held?.id, shown().page.id);
    assert.equal(shown().profile, "own");
  } finally {
    tabOwners.forget(first.page.id);
  }
});

/** The tabs of no application, which open a page in a tab after the others as the engine does. */
function strip(addresses: readonly string[], onShow: number, opens = true) {
  const states = new Map<ListTab, TabState>();
  const names = addresses.map((address, at) => ({ id: at + 1, address, title: "", visit: 1 }));
  const shows = (now: typeof names, shown: number) =>
    states.set(tab, { ...OFF, address: "", look: "system", shown, tabs: now });
  const now = () => states.get(tab)?.tabs ?? [];
  const tab: ListTab = {
    profile: "work",
    page: { id: 1 },
    open: async (url) => void shows([{ id: 1, address: url.href, title: "", visit: 2 }], 0),
    openSource: async (url) => {
      if (opens) {
        const made = { id: 50, address: url.href, title: "Openings", visit: 1 };
        shows([...now(), made], now().length);
      }
      return opens;
    },
    show: (at) => void shows([...now()], at),
    close: async (id) => {
      shows(
        now().filter((one) => one.id !== id),
        0,
      );
    },
  };
  shows(names, onShow);
  const reloads: number[] = [];
  const tabs = findTabs({
    tabs: { made: () => undefined, persons: () => tab },
    now: () => undefined,
    onFirst: () => false,
    follow: () => undefined,
    states,
    personDrives: () => true,
    pageOf: (id) => ({
      id,
      getURL: () => now().find((one) => one.id === id)?.address ?? "",
      reload: () => void reloads.push(id),
    }),
    profiles: { of: () => "work", give: async () => async () => undefined },
  });
  const shown = () => now()[states.get(tab)?.shown ?? 0]?.id;
  return { tabs, shown, reloads, ids: () => now().map(({ id }) => id) };
}
const NEXT = "https://orchard.example.com/jobs";

void test("the next list of a look again takes the place of the one before it, and closes again", async () => {
  const { tabs, shown, ids } = strip([LIST, "https://board.example.com/jobs"], 1);
  const opened = await tabs.openBehind(NEXT, "work", 2);
  assert.deepEqual([opened?.page.id, shown(), ids()], [50, 50, [1, 2, 50]]);
  const now = opened?.now();
  assert.deepEqual([now?.address, now?.title, now?.profile], [NEXT, "Openings", "work"]);
  await opened?.closes();
  assert.deepEqual(ids(), [1, 2]);
  assert.equal(opened?.now(), undefined);
});

void test("a posting the person looks at stays on show while the next list opens behind it", async () => {
  const { tabs, shown, ids } = strip([LIST, "https://jobs.example.com/job/4"], 1);
  const opened = await tabs.openBehind(NEXT, "work", 1);
  assert.deepEqual([opened?.page.id, shown(), ids()], [50, 2, [1, 2, 50]]);
});

void test("a list that is open already loads anew in its tab, so no look adds one more", async () => {
  const { tabs, shown, ids, reloads } = strip([LIST, NEXT], 0);
  const opened = await tabs.openBehind(NEXT, "work", 1);
  assert.deepEqual([opened?.page.id, shown(), ids(), reloads], [2, 2, [1, 2], [2]]);
  // It was there before the look, so it stays.
  await opened?.closes();
  assert.deepEqual(ids(), [1, 2]);
  // The person looks at another tab than the list read before.
  const other = strip([LIST, NEXT, "https://jobs.example.com/job/4"], 2);
  await other.tabs.openBehind(NEXT, "work", 1);
  assert.deepEqual([other.shown(), other.reloads], [3, [2]]);
});

void test("a list that opened in the empty first tab leaves it, and one with no room opens nothing", async () => {
  const { tabs, ids } = strip([""], 0);
  const opened = await tabs.openBehind(NEXT, "work", undefined);
  await opened?.closes();
  assert.deepEqual([opened?.page.id, ids()], [1, [1]]);
  assert.equal(await strip([LIST], 0, false).tabs.openBehind(NEXT, "work", 1), undefined);
});
