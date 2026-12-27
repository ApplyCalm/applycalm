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
