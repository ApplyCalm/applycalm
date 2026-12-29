// The browser beside a look for jobs (ARCHITECTURE §6.6). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TabName, TabState } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { findTabs, type ListTab } from "../../src/main/find-tabs.ts";
import { counted } from "../held.ts";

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
    pageOf: (id) => ({ id, getURL: () => LIST }),
    uses: () => ({ why: () => undefined, end: () => undefined }),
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

const NEXT = "https://orchard.example.com/jobs";

/** `names` with what `change` says of the tab `id`. */
const changedIn = (names: readonly TabName[], id: number | undefined, change: Partial<TabName>) =>
  names.map((one) => (one.id === id ? { ...one, ...change } : one));

/** The person's presses. One that came before a watch of its tab began is lost. */
function presses() {
  /** What hears of a press, by the watch it belongs to, and the tab of that watch. */
  const hears = new Map<object, { readonly id: number; readonly heard: (id: number) => void }>();
  const watches = counted();
  return {
    press: (id: number) => hears.forEach(({ heard }) => heard(id)),
    uses: ({ id }: { readonly id: number }) => {
      let why: "taken" | undefined;
      const watch = { why: () => why, end: () => void hears.delete(watch) };
      watches.add(watch);
      hears.set(watch, { id, heard: (pressed) => (why = pressed === id ? "taken" : why) });
      return watch;
    },
    watched: () => [...hears.values()].map(({ id }) => id),
    watches,
  };
}

/** `names` without the tab `id`, and the place of the one on show among them. */
function closedIn(names: readonly TabName[], id: number, onShow: number) {
  const rest = names.filter((one) => one.id !== id);
  const seen = names[onShow]?.id;
  return [
    rest,
    Math.max(
      0,
      rest.findIndex((one) => one.id === seen),
    ),
  ] as const;
}

/** The set of tabs of each browser profile, which has the pages of `addresses` at first. */
function tabSets(addresses: readonly string[], onShow: number, opens: boolean) {
  const states = new Map<ListTab, TabState>();
  const sets = new Map<string, ListTab>();
  let last = 49;
  const cues: { opening?: (() => void) | undefined } = {};
  /** The addresses loaded in tabs that were there, by the id of each. */
  const loads: [number | undefined, string][] = [];
  const namesIn = (tab: ListTab) => states.get(tab)?.tabs ?? [];
  const onShowIn = (tab: ListTab) => states.get(tab)?.shown ?? 0;
  const shows = (tab: ListTab, now: readonly TabName[], shown: number) =>
    states.set(tab, { ...OFF, address: "", look: "system", shown, tabs: now });
  const tabOf = (profile: string): ListTab => {
    const from = sets.size * 10;
    const tab: ListTab = {
      profile,
      page: { id: from + 1 },
      open: async (url) => {
        const { id } = namesIn(tab)[onShowIn(tab)] ?? {};
        loads.push([id, url.href]);
        // Its site leads on to an address of its own.
        shows(tab, changedIn(namesIn(tab), id, { address: `${url.href}?all` }), onShowIn(tab));
      },
      openSource: async (url) => {
        if (opens) {
          last += 1;
          const made = { id: last, address: `${url.href}?all`, title: "Openings", visit: 1 };
          shows(tab, [...namesIn(tab), made], namesIn(tab).length);
          // The look of the app can keep a new page waiting before it loads.
          queueMicrotask(() => cues.opening?.());
          await new Promise(setImmediate);
        }
        return opens;
      },
      show: (at) => void shows(tab, [...namesIn(tab)], at),
      close: async (id) => void shows(tab, ...closedIn(namesIn(tab), id, onShowIn(tab))),
    };
    const names = addresses.map((address, at) => ({
      id: from + at + 1,
      address,
      title: "",
      visit: 1,
    }));
    shows(tab, names, onShow);
    sets.set(profile, tab);
    return tab;
  };
  const of = (profile: string) => sets.get(profile) ?? tabOf(profile);
  return { states, sets, of, cues, loads, namesIn, onShowIn, shows };
}

/**
 * The tabs of no application, which open a page in a tab after the others as the engine does. A
 * browser profile has its own.
 */
function strip(addresses: readonly string[], onShow: number, opens = true) {
  const { states, sets, of, cues, loads, namesIn, onShowIn, shows } = tabSets(
    addresses,
    onShow,
    opens,
  );
  let picked = "work";
  const work = of("work");
  const { press, uses, watched, watches } = presses();
  const tabs = findTabs({
    tabs: { made: () => undefined, persons: () => of(picked) },
    now: () => undefined,
    onFirst: () => false,
    follow: () => undefined,
    states,
    personDrives: () => true,
    pageOf: (id) => {
      const name = [...sets.values()].flatMap(namesIn).find((one) => one.id === id);
      return name && { id, getURL: () => name.address };
    },
    profiles: {
      of: () => picked,
      give: async (_application, profile) => {
        picked = profile;
        return async () => undefined;
      },
    },
    uses,
  });
  /** The engine tells that the page of the tab `id` could not even begin to load. */
  const fails = (id: number) =>
    shows(work, changedIn(namesIn(work), id, { failed: true }), onShowIn(work));
  return {
    tabs,
    shown: () => namesIn(work)[onShowIn(work)]?.id,
    press,
    cues,
    loads,
    fails,
    show: work.show,
    close: work.close,
    watched,
    watches,
    ids: (profile = "work") => namesIn(of(profile)).map(({ id }) => id),
  };
}

void test("the next list of a look again takes the place of the one before it, and closes again", async () => {
  const { tabs, shown, ids } = strip([LIST, "https://board.example.com/jobs"], 1);
  const opened = await tabs.openList(NEXT, "work", { after: 2 });
  assert.deepEqual([opened?.page.id, shown(), ids()], [50, 50, [1, 2, 50]]);
  const now = opened?.now();
  assert.deepEqual([now?.title, now?.profile], ["Openings", "work"]);
  await opened?.closes();
  assert.deepEqual(ids(), [1, 2]);
  assert.equal(opened?.now(), undefined);
});

void test("a posting the person looks at stays on show while the next list opens behind it", async () => {
  const { tabs, shown, ids } = strip([LIST, "https://jobs.example.com/job/4"], 1);
  const opened = await tabs.openList(NEXT, "work", { after: 1 });
  assert.deepEqual([opened?.page.id, shown(), ids()], [50, 2, [1, 2, 50]]);
});

void test("a list whose page never began to load says that it failed, on show or not", async () => {
  const { tabs, fails, show } = strip([LIST], 0);
  const opened = await tabs.openList(NEXT, "work", { after: 1 });
  assert.deepEqual(opened?.state(), { loading: false, failed: false });
  show(0);
  fails(50);
  assert.deepEqual(opened?.state(), { loading: false, failed: true });
});

void test("a tab the person used stays, with what they typed there", async () => {
  const { tabs, ids, press } = strip([LIST], 0);
  const opened = await tabs.openList(NEXT, "work", { after: 1 });
  press(50);
  assert.equal(opened?.left(), "taken");
  await opened?.closes();
  assert.deepEqual(ids(), [1, 50]);
  // Nor does the list load there again.
  await tabs.openList(NEXT, "work", { after: undefined });
  assert.deepEqual(ids(), [1, 50, 51]);
});

void test("a press while the list still opens takes its tab, and one in the tab it replaces keeps that", async () => {
  const { tabs, ids, press, cues } = strip([LIST], 0);
  cues.opening = () => press(50);
  const opened = await tabs.openList(NEXT, "work", "on show");
  assert.equal(opened?.left(), "taken");
  await opened?.closes();
  assert.deepEqual(ids(), [1, 50]);
  cues.opening = undefined;
  await tabs.openList(NEXT, "work", "on show");
  // The tab of the look before is theirs from the moment the next one opens.
  cues.opening = () => press(51);
  await tabs.openList(NEXT, "work", "on show");
  assert.deepEqual(ids(), [1, 50, 51, 52]);
});

void test("a list that opens in an empty tab on show is in that one", async () => {
  const { tabs, loads } = strip(["", ""], 1);
  const opened = await tabs.openList(NEXT, "work", "on show");
  assert.deepEqual([opened?.page.id, loads], [2, [[2, NEXT]]]);
});

void test("a tab that is gone is watched no longer, whoever closed it", async () => {
  const { tabs, ids, close, watched } = strip([LIST], 0);
  const opened = await tabs.openList(NEXT, "work", { after: 1 });
  assert.deepEqual(watched(), [50]);
  await opened?.closes();
  assert.deepEqual([ids(), watched()], [[1], []]);
  await tabs.openList(NEXT, "work", { after: 1 });
  await close(51);
  await tabs.openList(`${NEXT}/maps`, "work", { after: 1 });
  assert.deepEqual([ids(), watched()], [[1, 52], [52]]);
  // One a new list takes the place of is gone as well.
  await tabs.openList(`${NEXT}/maps`, "work", "on show");
  assert.deepEqual([ids(), watched()], [[1, 53], [53]]);
});

/** Tabs of which a look closed one and the person another, with a third still open. */
async function withTwoClosed() {
  const { tabs, close, ids, watches } = strip([LIST], 0);
  await (await tabs.openList(NEXT, "work", { after: 1 }))?.closes();
  await tabs.openList(NEXT, "work", { after: 1 });
  await close(51);
  await tabs.openList(NEXT, "work", { after: 1 });
  assert.deepEqual(ids(), [1, 52]);
  return { tabs, watches };
}

void test("nothing holds the watches of a tab that is gone", async () => {
  const { tabs, watches } = await withTwoClosed();
  // The open tab has two: one from while it opened, and one from then on.
  assert.equal(watches.made(), 6);
  assert.equal(await watches.held(2), 2);
  assert.equal(tabs.onShow(), undefined);
});

void test("looks in two browser profiles by turns keep to one tab in each", async () => {
  const { tabs, ids, press } = strip([LIST], 0);
  await tabs.openList(NEXT, "home", "on show");
  for (const profile of ["work", "home", "work", "home", "work"])
    await tabs.openList(NEXT, profile, "on show");
  assert.deepEqual(
    [ids("work"), ids("home")].map(({ length }) => length),
    [2, 2],
  );
  const later = await tabs.openList(NEXT, "home", "on show");
  await tabs.openList(NEXT, "work", "on show");
  // A press in the tab of one is heard after the other opened a list.
  press(later?.page.id ?? 0);
  assert.equal(later?.left(), "taken");
});

void test("a list the person opened by themselves never loads anew in their tab", async () => {
  const { tabs, ids, loads } = strip([LIST, NEXT], 1);
  await tabs.openList(NEXT, "work", "on show");
  assert.deepEqual([ids(), loads], [[1, 2, 50], []]);
});

void test("look after look, a list takes no more tabs, though its site leads to another address", async () => {
  const { tabs, ids, loads, shown, show } = strip([LIST], 0);
  await tabs.openList(NEXT, "work", "on show");
  // On show it makes way for a new one. Behind another tab it loads anew.
  await tabs.openList(NEXT, "work", "on show");
  assert.deepEqual([ids(), shown(), loads], [[1, 51], 51, []]);
  show(0);
  const behind = await tabs.openList(NEXT, "work", { after: undefined });
  assert.deepEqual([behind?.page.id, ids(), shown(), loads], [51, [1, 51], 1, [[51, NEXT]]]);
});

void test("a list that opened in the empty first tab leaves it, and one with no room opens nothing", async () => {
  const { tabs, ids } = strip([""], 0);
  const opened = await tabs.openList(NEXT, "work", { after: undefined });
  await opened?.closes();
  assert.deepEqual([opened?.page.id, ids()], [1, [1]]);
  assert.equal(await strip([LIST], 0, false).tabs.openList(NEXT, "work", { after: 1 }), undefined);
});
