// Opening a page the web search listed, beside its list, and reading it once it has drawn its jobs
// (ARCHITECTURE §6.6). A search result is untrusted, so its host has to be on the public web.
import { setTimeout as sleep } from "node:timers/promises";
import type { Resolve } from "@applycalm/browser-engine/guard/public";
import { publicOrFailed } from "@applycalm/browser-engine/navigate";
import { resolverOf } from "@applycalm/browser-engine/resolver";
import type { BrowserTab, TabState } from "@applycalm/browser-engine/tab";
import type { WebContents } from "electron";
import type { PageRead } from "./find-page.ts";
import { type FindTabs, findTabs } from "./find-tabs.ts";

/** How long the lookup of the page's host may take. */
const LOOKUP_MS = 10_000;
/** How long a page may load. One whose pictures never answer never ends, and is read as it is. */
const LOAD_MS = 20_000;
const POLL_MS = 100;

/**
 * `noTab`: the browser has as many tabs open as it takes. `away`: the person went to another tab or
 * application while the page loaded.
 */
export type PageOpened = "opened" | "noTab" | "notOpened" | "away";

/** The browser's tabs, and the way to a page a web search listed. */
export interface ListTabs extends FindTabs {
  /** Opens it in a browser profile beside its list, and answers once it has loaded. */
  readonly openPage: (address: string, profile: string) => Promise<PageOpened>;
}

interface Opener {
  readonly resolve: Resolve;
  /** Opens an address in a tab of its own, or shows the tab it is open in. */
  readonly open: (address: string) => Promise<boolean>;
  /** The tab on show beside the list, or none while the person looks at an application's. */
  readonly shown: () => Pick<TabState, "loading" | "failed" | "tabs" | "shown"> | undefined;
  readonly reload: () => void | Promise<void>;
}

const idOf = (tab: ReturnType<Opener["shown"]>) => tab?.tabs[tab.shown]?.id;

/** Whether the page on show opened, once it has ended loading. */
async function loaded(shown: Opener["shown"], most: number): Promise<PageOpened> {
  const until = Date.now() + most;
  const opened = idOf(shown());
  do {
    await sleep(POLL_MS);
    const tab = shown();
    if (tab === undefined || idOf(tab) !== opened) return "away";
    if (!tab.loading) return tab.failed === undefined ? "opened" : "notOpened";
  } while (Date.now() < until);
  return "opened";
}

/** Opens the page at `address` for the person, and answers once it has loaded. */
export async function opensPage(
  { resolve, open, shown, reload }: Opener,
  address: string,
  most = LOAD_MS,
): Promise<PageOpened> {
  if ((await publicOrFailed(address, resolve, LOOKUP_MS)) !== true) return "notOpened";
  if (!(await open(address))) return "noTab";
  // The tab may be there from a try that failed.
  if (shown()?.failed !== undefined) await reload();
  return loaded(shown, most);
}

type Tabs = Parameters<typeof findTabs<BrowserTab, WebContents>>[0] & {
  readonly states: ReadonlyMap<BrowserTab, TabState>;
};

/** The browser's tabs as Find jobs needs them, with the way to a page a web search listed. */
export function listTabsOf(options: Tabs): ListTabs {
  const find = findTabs(options);
  const own = () => options.tabs.persons(undefined);
  const tabs = {
    resolve: (host: string) => resolverOf(own().page.session)(host),
    shown: () => {
      const tab = own();
      return options.now() === tab ? options.states.get(tab) : undefined;
    },
    reload: () => own().reload(),
  };
  const openPage = (address: string, profile: string) =>
    opensPage({ ...tabs, open: (one) => find.openJob(one, profile) }, address);
  return { ...find, openPage };
}

/** How often a page is read again until it stays the same, and for how long, in milliseconds. */
const PACE = { wait: 500, most: 6000 };

/**
 * Reads a page the app just opened, once two reads in a row show the same list. Many a site draws
 * its jobs by script after it has loaded, and the person would have waited to see them.
 */
export async function readDrawn(
  read: () => Promise<PageRead>,
  { wait, most } = PACE,
): Promise<PageRead> {
  const until = Date.now() + most;
  let last = await read();
  while (Date.now() < until) {
    if ("refused" in last && last.refused === "signIn") return last;
    await sleep(wait);
    const next = await read();
    const still =
      "page" in last &&
      "page" in next &&
      (next.page.address(1) !== undefined || next.page.had) &&
      last.address === next.address &&
      last.page.text === next.page.text;
    if (still) return next;
    last = next;
  }
  return last;
}
