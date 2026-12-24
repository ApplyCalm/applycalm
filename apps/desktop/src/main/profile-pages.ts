// What the browser does with an application's pages as the person gives it another profile, or
// removes one (ARCHITECTURE §4.1). A page cannot change its session, so it opens again in another tab.
import { emptyPage } from "@applycalm/browser-engine/first-page";
import { stillSending } from "@applycalm/browser-engine/send-watch";
import type { BrowserTab, TabState } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { KeptTabs } from "./kept-tabs.ts";

export interface ProfilePages {
  /** Whether a page is open on New application. */
  readonly isOpen: () => boolean;
  /** Whether a form sent from a tab `move` would close has no answer yet. */
  readonly sending: (application: number | undefined) => boolean;
  /**
   * Takes the pages of `application`, or with none of a new one, out of the profile they are in
   * once `change` gave it another. Answers with what opens the page of the tab on show there.
   */
  readonly move: (
    application: number | undefined,
    change: () => Promise<void>,
  ) => Promise<() => Promise<void>>;
  /** Closes every tab in the profile `profile`, which the person removed. */
  readonly close: (profile: string) => void;
}

interface Browser {
  readonly tabs: KeptTabs<BrowserTab>;
  /** What each set of tabs told last. */
  readonly states: ReadonlyMap<BrowserTab, TabState>;
  readonly now: () => BrowserTab | undefined;
  readonly open: () => number | undefined;
  readonly follow: () => void;
  /** Makes a move of the person's in the tabs `tab`. */
  readonly byPerson: (
    move: () => void | Promise<void>,
    how: { readonly tab: BrowserTab },
  ) => Promise<void>;
}

/** The site at `address`, or nothing where a tab shows none. */
function siteAt(address: string | undefined): URL | undefined {
  const site = address === undefined ? null : URL.parse(address);
  return site?.protocol === "https:" || site?.protocol === "http:" ? site : undefined;
}

/** The application of a tab a page opened, or whose search result it shows. */
const whose = (id: number) => tabOwners.ownerOf(id) ?? tabOwners.sourceOf(id);

/** Finds the tabs of an application, wherever they are. */
function tabsOf({ tabs, states, now, open }: Browser) {
  const openedIn = (tab: BrowserTab) =>
    (states.get(tab)?.tabs ?? []).filter(({ id }) => id !== tab.page.id);
  return (application: number | undefined) => {
    const from = tabs.onShow(application, application === open() ? now() : undefined);
    // In tabs that show its page, one of nobody's is its too, as once it left work.
    const own = from === undefined ? [] : openedIn(from);
    const mine = own.filter(({ id }) => [undefined, application].includes(whose(id)));
    // A tab a page of its opened can stand beside the page of another application by now.
    const apart = tabs.all().filter((tab) => tab !== from && application !== undefined);
    const others = apart.flatMap((tab) =>
      openedIn(tab).flatMap(({ id }) => (whose(id) === application ? [{ tab, id }] : [])),
    );
    const opened = from === undefined ? [] : mine.map(({ id }) => ({ tab: from, id }));
    return { from, opened: [...opened, ...others] };
  };
}

type Found = ReturnType<ReturnType<typeof tabsOf>>;

/** The page to open again: that of the tab on show, or the first one's where that shows none of its. */
function pageOf(
  { from, opened }: Found,
  states: Browser["states"],
  application: number | undefined,
) {
  const state = from && states.get(from);
  const shown = state?.tabs[state.shown];
  const beside = opened.some(({ id }) => id === shown?.id) ? siteAt(shown?.address) : undefined;
  if (beside === undefined || shown === undefined)
    return { address: siteAt(state?.tabs[0]?.address) };
  const result = application !== undefined && tabOwners.sourceOf(shown.id) === application;
  return { address: beside, result: result ? application : undefined };
}

export function profilePages(browser: Browser): ProfilePages {
  const { tabs, states, now, open, follow, byPerson } = browser;
  const find = tabsOf(browser);
  return {
    isOpen: () => {
      const tab = tabs.onShow(undefined, open() === undefined ? now() : undefined);
      return (tab && states.get(tab)?.tabs)?.some(({ address }) => address !== "") === true;
    },
    sending: (application) => {
      const { from, opened } = find(application);
      const first = from === undefined ? [] : [from.page.id];
      return stillSending([...first, ...opened.map(({ id }) => id)]);
    },
    move: async (application, change) => {
      const found = find(application);
      const { from, opened } = found;
      const { address, result } = pageOf(found, states, application);
      await change();
      for (const { tab, id } of opened) tab.close(id);
      if (from !== undefined && !from.page.isDestroyed()) await emptyPage(from.page);
      follow();
      return async () => {
        if (address === undefined) return;
        const tab = tabs.persons(application);
        follow();
        // A search result stays one, so nothing sent there counts as the application's.
        if (result !== undefined) await tab.openSource(address, result);
        else await byPerson(() => tab.open(address), { tab });
      };
    },
    close: (profile) => {
      tabs.leave(profile);
      follow();
    },
  };
}
