// The browser beside a look for jobs (ARCHITECTURE §6.6). A list stands in the tabs of no
// application, and stays there while the applications made from it work in others.
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { BrowserTab, TabState } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { type WebContents, webContents } from "electron";

const lists = new WeakSet<object>();

/** Whether the person has a list of jobs open in `tab`, so no application's turn may take it. */
export const showsList = (tab: object): boolean => lists.has(tab);

interface Shown {
  readonly page: WebContents;
  readonly address: string;
  /** Whether a turn of the agent's drives it now. */
  readonly agentAtWork: boolean;
  /** Keeps the page beside the list: in its own tab, or opened once more off an application's. */
  readonly stays: () => void;
}

export interface FindTabs {
  readonly onShow: () => Shown | undefined;
  /** Opens a job beside its list, or shows it where it is open. False with too many tabs open. */
  readonly openJob: (address: string) => Promise<boolean>;
}

interface Tabs {
  readonly tabs: {
    readonly made: () => BrowserTab | undefined;
    readonly persons: (application: undefined) => BrowserTab;
  };
  readonly now: () => BrowserTab | undefined;
  readonly onFirst: (tab: BrowserTab) => boolean;
  readonly follow: () => void;
  readonly states: ReadonlyMap<BrowserTab, TabState>;
  /** Whether no turn of the agent's is at work, or the person took the tab. */
  readonly personDrives: () => boolean;
}

export function findTabs({ tabs, now, onFirst, follow, states, personDrives }: Tabs): FindTabs {
  const stays = async (tab: BrowserTab, address: string) => {
    const applications = tabOwners.ownerOf(tab.page.id) !== undefined;
    const own = applications ? tabs.persons(undefined) : tab;
    lists.add(own);
    const url = applications ? addressToOpen(address) : undefined;
    if (url !== undefined) await own.open(url);
  };
  return {
    onShow: () => {
      const tab = now();
      const { tabs: names = [], shown = 0 } = (tab && states.get(tab)) ?? {};
      const page = names[shown] && webContents.fromId(names[shown].id);
      if (tab === undefined || !page) return undefined;
      const address = page.getURL();
      return {
        page,
        address,
        agentAtWork: tab === tabs.made() && onFirst(tab) && !personDrives(),
        stays: () => void stays(tab, address),
      };
    },
    openJob: async (address) => {
      const url = addressToOpen(address);
      if (url === undefined) return false;
      const tab = tabs.persons(undefined);
      follow();
      const open = states.get(tab)?.tabs.findIndex((one) => one.address === url.href) ?? -1;
      if (open >= 0) {
        tab.show(open);
        return true;
      }
      return tab.openSource(url, undefined);
    },
  };
}
