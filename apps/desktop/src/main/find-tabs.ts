// The browser beside a look for jobs (ARCHITECTURE §6.6). A list stands in the tabs of no
// application, and stays there while the applications made from it work in others.
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { BrowserTab, TabState } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";
import type { BrowserProfiles } from "./browser-profiles.ts";
import { listTabs } from "./list-tabs.ts";

/** The tabs of the browser as a list needs them. */
export type ListTab = Pick<BrowserTab, "profile" | "open" | "openSource" | "show" | "close"> & {
  readonly page: Pick<WebContents, "id">;
};

type States = ReadonlyMap<ListTab, TabState>;

const lists = listTabs();
const pagesIn = (states: States, tab: ListTab) =>
  (states.get(tab)?.tabs ?? []).map(({ address }) => address);

/** Whether the person has a list of jobs open in `tab`, so no application's turn may take it. */
export const showsList = (states: States, tab: ListTab): boolean =>
  lists.shows(tab, pagesIn(states, tab));

type Page = Pick<WebContents, "getURL" | "reload">;

export interface Shown<P extends Page> {
  readonly page: P;
  readonly address: string;
  readonly title: string;
  readonly profile: string;
  /** Whether a turn of the agent's drives it now. */
  readonly agentAtWork: boolean;
  /**
   * Keeps the page beside the list: in its own tab, or opened once more off an application's. It
   * gives the page that stays, unless that is gone.
   */
  readonly stays: () => Promise<P | undefined>;
}

export interface FindTabs<P extends Page = WebContents> {
  readonly onShow: () => Shown<P> | undefined;
  /**
   * Opens a job beside its list in the browser profile of that, or shows it where it is open. False
   * with too many tabs open.
   */
  readonly openJob: (address: string, profile: string) => Promise<boolean>;
  /**
   * Opens a list in a tab of its own, and keeps the tab on show that the person looks at, unless
   * that is `after`, the one read before it. Nothing with too many tabs open.
   */
  readonly openBehind: (
    address: string,
    profile: string,
    after: number | undefined,
  ) => Promise<Behind<P> | undefined>;
}

interface Behind<P extends Page> {
  readonly page: P;
  readonly loads: () => boolean;
  /** What the tab shows by now, or nothing once it is gone. */
  readonly now: () => Shown<P> | undefined;
  /** Closes the tab, unless it stood there empty before. */
  readonly closes: () => Promise<void>;
}

interface Tabs<T extends ListTab, P extends Page> {
  readonly tabs: {
    readonly made: () => T | undefined;
    readonly persons: (application: undefined) => T;
  };
  readonly now: () => T | undefined;
  readonly onFirst: (tab: T) => boolean;
  /** The page of that id, unless it is gone. */
  readonly pageOf: (id: number) => P | undefined;
  readonly follow: () => void;
  readonly states: States;
  /** Whether no turn of the agent's is at work, or the person took the tab. */
  readonly personDrives: () => boolean;
  readonly profiles: Pick<BrowserProfiles, "of" | "give">;
}

/** Opens `url` in a tab of its own, and in the first one only while that has no page. */
async function opensIn(states: States, tab: ListTab, url: URL): Promise<boolean> {
  if (pagesIn(states, tab).some((address) => /^https?:/.test(address)))
    return tab.openSource(url, undefined);
  await tab.open(url);
  return true;
}

/** Tells the page a tab shows and its title, unless it is gone. */
const shownBy =
  <P extends Page>({ states, pageOf }: Pick<Tabs<ListTab, P>, "states" | "pageOf">) =>
  (tab: ListTab) => {
    const { tabs: names = [], shown = 0 } = states.get(tab) ?? {};
    const name = names[shown];
    const page = name && pageOf(name.id);
    return page && { page, title: name.title };
  };

interface BehindWays<T extends ListTab, P extends Page> {
  readonly standsIn: (profile: string) => Promise<void>;
  readonly shownOn: (tab: T, on: Pick<Shown<P>, "page" | "title">) => Shown<P>;
}

/**
 * Opens `url` in `tab`, and at once brings back the tab the person looks at, unless it is `after`. A
 * page that is open there loads anew, as it may show its list as it was yesterday.
 */
async function opensUnder<P extends Page>(
  { states, pageOf }: Pick<Tabs<ListTab, P>, "states" | "pageOf">,
  tab: ListTab,
  { url, after }: { readonly url: URL; readonly after: number | undefined },
): Promise<boolean> {
  const { tabs: before = [], shown = 0 } = states.get(tab) ?? {};
  const seen = before[shown];
  const open = before.findIndex(({ address }) => address === url.href);
  const name = before[open];
  const there = name && pageOf(name.id);
  if (there !== undefined) {
    if (seen === undefined || seen.id === after) tab.show(open);
    there.reload();
    return true;
  }
  const opened = opensIn(states, tab, url);
  // The new tab is there at once, and comes on show.
  if (seen !== undefined && seen.id !== after && seen.address !== "") {
    const at = states.get(tab)?.tabs.findIndex(({ id }) => id === seen.id) ?? -1;
    if (at >= 0) tab.show(at);
  }
  return opened;
}

const behindWith =
  <T extends ListTab, P extends Page>(
    { tabs, follow, states, pageOf }: Tabs<T, P>,
    { standsIn, shownOn }: BehindWays<T, P>,
  ): FindTabs<P>["openBehind"] =>
  async (address, profile, after) => {
    const url = addressToOpen(address);
    if (url === undefined) return undefined;
    await standsIn(profile);
    const tab = tabs.persons(undefined);
    follow();
    const names = () => states.get(tab)?.tabs ?? [];
    const before = names();
    let opened = false;
    await lists.holds(tab, address, async () => {
      opened = await opensUnder({ states, pageOf }, tab, { url, after });
    });
    const isNew = names().length > before.length;
    const own = isNew
      ? names().find(({ id }) => !before.some((one) => one.id === id))
      : (names().find((one) => one.address === url.href) ??
        names().find(({ id }) => id === tab.page.id));
    const page = own && pageOf(own.id);
    if (!opened || own === undefined || !page) return undefined;
    const nameNow = () => names().find(({ id }) => id === own.id);
    return {
      page,
      loads: () => nameNow()?.loading === true,
      now: () => {
        const name = nameNow();
        return name && shownOn(tab, { page, title: name.title });
      },
      closes: async () => {
        if (isNew && nameNow() !== undefined) await tab.close(own.id);
      },
    };
  };

export function findTabs<T extends ListTab, P extends Page>(options: Tabs<T, P>): FindTabs<P> {
  const { tabs, now, onFirst, follow, states, personDrives, profiles } = options;
  /** Has the pages of no application open in `profile`, where the list's site knows the person. */
  const standsIn = async (profile: string) => {
    if (profiles.of(undefined) !== profile) await profiles.give(undefined, profile);
  };
  const shownIn = shownBy(options);
  const stays = async (tab: ListTab, page: P, address: string): Promise<P | undefined> => {
    const owner = tabOwners.ownerOf(tab.page.id);
    const url = addressToOpen(address);
    if (owner === undefined || url === undefined) {
      await lists.holds(tab, address);
      return page;
    }
    // Off the application's tabs, in its browser profile, or the site would ask to sign in again.
    await standsIn(profiles.of(owner));
    const own = tabs.persons(undefined);
    // The pane would stay on the tab of the profile before.
    follow();
    let opened = true;
    await lists.holds(own, address, async () => {
      opened = await opensIn(states, own, url);
    });
    return opened ? shownIn(own)?.page : undefined;
  };
  const shownOn = (tab: T, { page, title }: Pick<Shown<P>, "page" | "title">): Shown<P> => {
    const address = page.getURL();
    return {
      page,
      address,
      title,
      profile: tab.profile,
      agentAtWork: tab === tabs.made() && onFirst(tab) && !personDrives(),
      stays: () => stays(tab, page, address),
    };
  };
  return {
    onShow: () => {
      const tab = now();
      const on = tab && shownIn(tab);
      return tab && on ? shownOn(tab, on) : undefined;
    },
    openBehind: behindWith(options, { standsIn, shownOn }),
    openJob: async (address, profile) => {
      const url = addressToOpen(address);
      if (url === undefined) return false;
      await standsIn(profile);
      const tab = tabs.persons(undefined);
      follow();
      const open = states.get(tab)?.tabs.findIndex((one) => one.address === url.href) ?? -1;
      if (open >= 0) {
        tab.show(open);
        await lists.holds(tab, address);
        return true;
      }
      let opened = false;
      await lists.holds(tab, address, async () => {
        opened = await opensIn(states, tab, url);
      });
      return opened;
    },
  };
}
