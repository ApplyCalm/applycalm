// The browser beside a look for jobs (ARCHITECTURE §6.6). A list stands in the tabs of no
// application, and stays there while the applications made from it work in others.
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { BrowserTab, TabState } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";
import type { BrowserProfiles } from "./browser-profiles.ts";
import { listTabs } from "./list-tabs.ts";

/** The tabs of the browser as a list needs them. */
export type ListTab = Pick<BrowserTab, "profile" | "open" | "openSource" | "show"> & {
  readonly page: Pick<WebContents, "id">;
};

type States = ReadonlyMap<ListTab, TabState>;

const lists = listTabs();
const pagesIn = (states: States, tab: ListTab) =>
  (states.get(tab)?.tabs ?? []).map(({ address }) => address);

/** Whether the person has a list of jobs open in `tab`, so no application's turn may take it. */
export const showsList = (states: States, tab: ListTab): boolean =>
  lists.shows(tab, pagesIn(states, tab));

type Page = Pick<WebContents, "getURL">;

interface Shown<P extends Page> {
  readonly page: P;
  readonly address: string;
  readonly title: string;
  readonly profile: string;
  /** Whether a turn of the agent's drives it now. */
  readonly agentAtWork: boolean;
  /** Keeps the page beside the list: in its own tab, or opened once more off an application's. */
  readonly stays: () => Promise<void>;
}

export interface FindTabs<P extends Page = WebContents> {
  readonly onShow: () => Shown<P> | undefined;
  /**
   * Opens a job beside its list in the browser profile of that, or shows it where it is open. False
   * with too many tabs open.
   */
  readonly openJob: (address: string, profile: string) => Promise<boolean>;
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

export function findTabs<T extends ListTab, P extends Page>(options: Tabs<T, P>): FindTabs<P> {
  const { tabs, now, onFirst, follow, states, pageOf, personDrives, profiles } = options;
  /** Opens `url` in a tab of its own, and in the first one only while that has no page. */
  const opensIn = async (tab: ListTab, url: URL): Promise<boolean> => {
    if (pagesIn(states, tab).some((address) => /^https?:/.test(address)))
      return tab.openSource(url, undefined);
    await tab.open(url);
    return true;
  };
  /** Has the pages of no application open in `profile`, where the list's site knows the person. */
  const standsIn = async (profile: string) => {
    if (profiles.of(undefined) !== profile) await profiles.give(undefined, profile);
  };
  const stays = async (tab: ListTab, address: string) => {
    const owner = tabOwners.ownerOf(tab.page.id);
    const url = addressToOpen(address);
    if (owner === undefined || url === undefined) return lists.holds(tab, address);
    // Off the application's tabs, in its browser profile, or the site would ask to sign in again.
    await standsIn(profiles.of(owner));
    const own = tabs.persons(undefined);
    // The pane would stay on the tab of the profile before.
    follow();
    await lists.holds(own, address, () => opensIn(own, url));
  };
  return {
    onShow: () => {
      const tab = now();
      const { tabs: names = [], shown = 0 } = (tab && states.get(tab)) ?? {};
      const name = names[shown];
      const page = name && pageOf(name.id);
      if (tab === undefined || !page) return undefined;
      const address = page.getURL();
      return {
        page,
        address,
        title: name.title,
        profile: tab.profile,
        agentAtWork: tab === tabs.made() && onFirst(tab) && !personDrives(),
        stays: () => stays(tab, address),
      };
    },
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
        opened = await opensIn(tab, url);
      });
      return opened;
    },
  };
}
