// Opening a page the web search listed, beside its list, and reading it once it has drawn its jobs
// (ARCHITECTURE §6.6). A search result is untrusted, so its host has to be on the public web.
import { setTimeout as sleep } from "node:timers/promises";
import type { Resolve } from "@applycalm/browser-engine/guard/public";
import { publicOrFailed } from "@applycalm/browser-engine/navigate";
import { lastOpened } from "@applycalm/browser-engine/page-owners";
import type { BrowserTab, TabState } from "@applycalm/browser-engine/tab";
import type { WebContents } from "electron";
import { holdOf, type PageHold, tellsOf } from "./find-hold.ts";
import type { ListRead, PageRead } from "./find-page.ts";
import { type FindTabs, findTabs, type Shown } from "./find-tabs.ts";
import { listTellsOf, watchOf } from "./find-watch.ts";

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

/** How a page opens: until `stop` aborts, and `anew` where a tab may show it as it was before. */
export interface OpenHow {
  readonly stop?: AbortSignal;
  readonly anew?: boolean;
}

/** How the person took a tab: they used it, or its page went. */
export type Left = "taken" | "away";

/** A list that opened in a tab of its own for a look that goes on by itself. */
export interface ListBehind {
  readonly hold: PageHold;
  /** Its page's id. */
  readonly tab: number;
  readonly left: () => Left | undefined;
  /** Closes that tab, unless it was there before or the person used it. */
  readonly closes: () => Promise<void>;
}

/** Why a list did not open behind: the person took its tab meanwhile, or as for any page. */
export type NotBehind = Exclude<NotOpened, "away"> | { readonly left: Left };

/** The browser's tabs, and the way to a page a web search listed. */
export interface ListTabs extends Omit<FindTabs, "openList"> {
  /** Opens it in a browser profile beside its list, and answers once it has loaded. */
  readonly openPage: (address: string, profile: string, how?: OpenHow) => Promise<PageOpened>;
  readonly openBehind: (
    address: string,
    profile: string,
    how: { readonly stop: AbortSignal; readonly after: number | undefined },
  ) => Promise<(ListBehind & { readonly shown: Shown<WebContents> }) | NotBehind>;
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
  readonly shown: () => Pick<TabState, "loading" | "failed" | "address"> | undefined;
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

/** Why the page `address` led to does not stand, or nothing where its host is on the public web. */
async function offWeb(
  { resolve, shown }: Pick<Opener, "resolve" | "shown">,
  address: string,
  { hold, stop }: { readonly hold: LoadingHold; readonly stop: AbortSignal },
): Promise<NotOpened | undefined> {
  const end = shown()?.address ?? address;
  // The listed host was looked up before anything opened.
  if (URL.parse(end)?.host === URL.parse(address)?.host) return undefined;
  const found = await Promise.race([publicOrFailed(end, resolve, LOOKUP_MS), stopped(stop)]);
  if (stop.aborted) return "cancelled";
  if (!hold.stands()) return "away";
  return found === true ? undefined : "notOpened";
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
  const lost = await loaded(opener, hold, { stop, most });
  // From here on any other document is another page.
  hold.loaded();
  const why = lost ?? (await offWeb(opener, address, { hold, stop }));
  if (why === undefined) return hold;
  hold.end();
  return why;
}

/**
 * Where each listed page stood last. A site may change the address of a page that stays open, and
 * the next press shows that tab then, where it would open one more.
 */
export function standsAt(now: () => string | undefined) {
  const stood = new Map<string, string>();
  return {
    /** The address to open `address` at: where it stood last, while a tab is there still. */
    last: (address: string, isOpen: (address: string) => boolean): string => {
      const last = stood.get(address);
      return last !== undefined && isOpen(last) ? last : address;
    },
    /** `hold`, which notes where its page stands now and as it is let go. */
    follow: (address: string, hold: PageHold): PageHold => {
      const notes = () => {
        const at = now();
        if (at !== undefined && hold.stands()) stood.set(address, at);
      };
      notes();
      return {
        stands: hold.stands,
        end: () => {
          notes();
          hold.end();
        },
      };
    },
  };
}

type Tabs = Omit<Parameters<typeof findTabs<BrowserTab, WebContents>>[0], "uses"> & {
  readonly states: ReadonlyMap<BrowserTab, TabState>;
  readonly profiles: { readonly resolveIn: (profile: string) => Resolve };
};

// Chromium's word for a load that another one took the place of.
const ABORTED = -3;

type Made = NonNullable<Awaited<ReturnType<FindTabs["openList"]>>>;

/** Hears why the page of `made` did not load, until `end`. */
function failureOf({ page }: Pick<Made, "page">) {
  let failed: string | undefined;
  const hears = (...failure: readonly [unknown, number, string, string, boolean, ...unknown[]]) => {
    const [, code, reason, , isMainFrame] = failure;
    if (isMainFrame && code !== ABORTED) failed = reason;
  };
  page.on("did-fail-load", hears);
  return {
    why: () => failed,
    end: () => {
      if (!page.isDestroyed()) page.off("did-fail-load", hears);
    },
  };
}

/** Opens a list in a tab of its own, whatever the pane shows. */
const opensBehind =
  (find: FindTabs, profiles: Tabs["profiles"]): ListTabs["openBehind"] =>
  async (address, profile, { stop, after }) => {
    let made: Made | undefined;
    let failure: ReturnType<typeof failureOf> | undefined;
    const opener: Opener = {
      resolve: profiles.resolveIn(profile),
      open: async (one) => {
        made = await find.openList(one, profile, { after });
        failure = made && failureOf(made);
        return made !== undefined;
      },
      holds: (one) => {
        if (made === undefined) return undefined;
        const { left } = made;
        const hold = holdOf({ address: one, tells: tellsOf(made.page), onShow: () => true });
        return { ...hold, stands: () => hold.stands() && left() === undefined };
      },
      shown: () => {
        if (made === undefined || made.page.isDestroyed()) return undefined;
        const failed = failure?.why();
        const loading = made.loads();
        return { loading, address: made.page.getURL(), ...(failed ? { failed } : {}) };
      },
      reload: () => undefined,
    };
    const hold = await opensPage(opener, address, { stop });
    failure?.end();
    if (hold === "away") return { left: made?.left() ?? "away" };
    const shown = made?.now();
    if (typeof hold !== "string" && made !== undefined && shown !== undefined)
      return { hold, tab: made.page.id, left: made.left, closes: made.closes, shown };
    if (typeof hold !== "string") hold.end();
    await made?.closes();
    return typeof hold === "string" ? hold : { left: "away" };
  };

const uses = (page: WebContents, address: string) => watchOf(listTellsOf(page), address);

/** The browser's tabs as Find jobs needs them, with the way to a page a web search listed. */
export function listTabsOf(options: Tabs): ListTabs {
  const find = findTabs({ ...options, uses });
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
  const places = standsAt(() => shown()?.address);
  const isOpen = (address: string) =>
    states.get(own())?.tabs.some((one) => one.address === address) === true;
  const openPage: ListTabs["openPage"] = async (address, profile, { stop, anew } = {}) => {
    const opened = await opensPage(
      {
        resolve: options.profiles.resolveIn(profile),
        // A tab that is there may show the list as it was yesterday.
        open: async (one) =>
          anew
            ? (await find.openList(one, profile, "on show")) !== undefined
            : find.openJob(places.last(one, isOpen), profile),
        holds,
        shown,
        reload: () => own().reload(),
      },
      address,
      stop === undefined ? {} : { stop },
    );
    return typeof opened === "string" ? opened : places.follow(address, opened);
  };
  return { ...find, openPage, openBehind: opensBehind(find, options.profiles) };
}

/** How often a page is read again until it stays the same, and for how long, in milliseconds. */
const PACE = { wait: 500, most: 6000 };

/** What a read of a held page comes to: the page, or why there is none. */
export type HeldRead = PageRead | { readonly refused: "away" | "cancelled" };

/**
 * Reads the page `hold` holds, once two reads in a row show the same list. Many a site draws its
 * jobs by script after it has loaded, and the person would have waited to see them. A page that
 * went meanwhile gives nothing, whatever was read. After a press that shows more, only what `isNew`
 * is read.
 */
export async function readDrawn(
  read: () => Promise<PageRead>,
  hold: Pick<PageHold, "stands">,
  {
    stop,
    wait = PACE.wait,
    most = PACE.most,
    isNew = () => true,
  }: Partial<typeof PACE> & {
    readonly stop: AbortSignal;
    readonly isNew?: (read: ListRead) => boolean;
  },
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
      last.page.text === next.page.text &&
      isNew(next);
    if (still) return next;
    last = next;
  }
  return last;
}
