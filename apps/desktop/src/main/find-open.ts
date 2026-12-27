// Opening a page the web search listed, beside its list, and reading it once it has drawn its jobs
// (ARCHITECTURE §6.6). A search result is untrusted, so its host has to be on the public web.
import { setTimeout as sleep } from "node:timers/promises";
import type { Resolve } from "@applycalm/browser-engine/guard/public";
import { publicOrFailed } from "@applycalm/browser-engine/navigate";
import { lastOpened } from "@applycalm/browser-engine/page-owners";
import type { BrowserTab, TabState } from "@applycalm/browser-engine/tab";
import type { WebContents } from "electron";
import { holdOf, type PageHold, tellsOf } from "./find-hold.ts";
import type { PageRead } from "./find-page.ts";
import { type FindTabs, findTabs } from "./find-tabs.ts";

/** How long the lookup of the page's host may take. */
const LOOKUP_MS = 10_000;
/** How long a page may load. One whose pictures never answer never ends, and is read as it is. */
const LOAD_MS = 20_000;
const POLL_MS = 100;

/**
 * Why a listed page did not open. `noTab`: the browser has as many tabs open as it takes. `away`:
 * the person went to another page, tab or application while it loaded. `cancelled`: they stopped it.
 */
export type NotOpened = "noTab" | "notOpened" | "away" | "cancelled";
/** The page that opened, held until it is read, or why it did not. */
export type PageOpened = PageHold | NotOpened;

/** The browser's tabs, and the way to a page a web search listed. */
export interface ListTabs extends FindTabs {
  /** Opens it in a browser profile beside its list, and answers once it has loaded. */
  readonly openPage: (address: string, profile: string, stop?: AbortSignal) => Promise<PageOpened>;
}

type LoadingHold = ReturnType<typeof holdOf>;

interface Opener {
  /** Looks a host up by the sign-ins its tab will have, with no tab made for it. */
  readonly resolve: Resolve;
  /** Opens an address in a tab of its own, or shows the tab it is open in. */
  readonly open: (address: string) => Promise<boolean>;
  /** Holds the page on show, opened at that address, or nothing once another shows. */
  readonly holds: (address: string) => LoadingHold | undefined;
  /** What the tab on show says of its load. */
  readonly shown: () => Pick<TabState, "loading" | "failed"> | undefined;
  readonly reload: () => void | Promise<void>;
}

/** Ends once `stop` aborts. */
const stopped = (stop: AbortSignal) =>
  new Promise<false>((resolve) => {
    if (stop.aborted) resolve(false);
    stop.addEventListener("abort", () => resolve(false), { once: true });
  });

/** Why the page `hold` holds did not open, or nothing once it has loaded. */
async function loaded(
  { shown }: Pick<Opener, "shown">,
  hold: LoadingHold,
  { stop, most }: { readonly stop: AbortSignal; readonly most: number },
): Promise<NotOpened | undefined> {
  const until = Date.now() + most;
  do {
    await sleep(POLL_MS);
    if (stop.aborted) return "cancelled";
    const tab = shown();
    if (tab === undefined || !hold.stands()) return "away";
    if (!tab.loading) return tab.failed === undefined ? undefined : "notOpened";
  } while (Date.now() < until);
  return undefined;
}

/** Opens the page at `address` for the person, and answers once it has loaded or `stop` aborts. */
export async function opensPage(
  opener: Opener,
  address: string,
  { stop = new AbortController().signal, most = LOAD_MS } = {},
): Promise<PageOpened> {
  const { resolve, open, holds, shown, reload } = opener;
  const found = await Promise.race([publicOrFailed(address, resolve, LOOKUP_MS), stopped(stop)]);
  if (stop.aborted) return "cancelled";
  if (found !== true) return "notOpened";
  if (!(await open(address))) return "noTab";
  const hold = holds(address);
  if (hold === undefined) return "away";
  // The tab may be there from a try that failed.
  if (shown()?.failed !== undefined) await reload();
  const why = await loaded(opener, hold, { stop, most });
  hold.loaded();
  if (why === undefined) return hold;
  hold.end();
  return why;
}

type Tabs = Parameters<typeof findTabs<BrowserTab, WebContents>>[0] & {
  readonly states: ReadonlyMap<BrowserTab, TabState>;
  readonly profiles: { readonly resolveIn: (profile: string) => Resolve };
};

/** The browser's tabs as Find jobs needs them, with the way to a page a web search listed. */
export function listTabsOf(options: Tabs): ListTabs {
  const find = findTabs(options);
  const { now, states, pageOf } = options;
  const own = () => options.tabs.persons(undefined);
  const shown = () => {
    const tab = now();
    return tab === undefined ? undefined : states.get(tab);
  };
  const idOnShow = () => {
    const state = shown();
    return state?.tabs[state.shown]?.id;
  };
  const holds = (address: string) => {
    const id = idOnShow();
    const page = id === undefined ? undefined : pageOf(id);
    if (page === undefined || now() !== own()) return undefined;
    // The person may have typed another address before this one began.
    const last = lastOpened(page);
    if (last !== undefined && last !== address) return undefined;
    return holdOf({ address, tells: tellsOf(page), onShow: () => idOnShow() === id });
  };
  const openPage = (address: string, profile: string, stop?: AbortSignal) =>
    opensPage(
      {
        resolve: options.profiles.resolveIn(profile),
        open: (one) => find.openJob(one, profile),
        holds,
        shown,
        reload: () => own().reload(),
      },
      address,
      { stop },
    );
  return { ...find, openPage };
}

/** How often a page is read again until it stays the same, and for how long, in milliseconds. */
const PACE = { wait: 500, most: 6000 };

/** What a read of a held page comes to: the page, or why there is none. */
export type HeldRead = PageRead | { readonly refused: "away" | "cancelled" };

/**
 * Reads the page `hold` holds, once two reads in a row show the same list. Many a site draws its
 * jobs by script after it has loaded, and the person would have waited to see them. A page that
 * went meanwhile gives nothing, whatever was read.
 */
export async function readDrawn(
  read: () => Promise<PageRead>,
  hold: Pick<PageHold, "stands">,
  {
    stop,
    wait = PACE.wait,
    most = PACE.most,
  }: Partial<typeof PACE> & { readonly stop: AbortSignal },
): Promise<HeldRead> {
  const reads = async (): Promise<HeldRead> => {
    if (stop.aborted) return { refused: "cancelled" };
    if (!hold.stands()) return { refused: "away" };
    const page = await read();
    if (stop.aborted) return { refused: "cancelled" };
    return hold.stands() ? page : { refused: "away" };
  };
  const until = Date.now() + most;
  let last = await reads();
  while (Date.now() < until) {
    if ("refused" in last && last.refused !== "unreadable") return last;
    await sleep(wait);
    const next = await reads();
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
