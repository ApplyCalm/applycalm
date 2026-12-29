// The browser beside a look for jobs (ARCHITECTURE §6.6). A list stands in the tabs of no
// application, and stays there while the applications made from it work in others.
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { BrowserTab, TabState } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";
import type { BrowserProfiles } from "./browser-profiles.ts";
import type { Watch } from "./find-watch.ts";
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

type Page = Pick<WebContents, "getURL" | "id">;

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
   * Opens a list anew, and never in a tab the person looks at or used. One tab a look opened for it
   * before serves again. Nothing with too many tabs open.
   */
  readonly openList: (
    address: string,
    profile: string,
    how: ListHow,
  ) => Promise<Made<P> | undefined>;
}

/** Whether the list comes on show, or only in place of the tab `after`, the one read before it. */
export type ListHow = "on show" | { readonly after: number | undefined };

/** Hears of the person's use of a tab from the moment it opened a list. */
type Uses = Pick<Watch, "why" | "end">;

/** The tab a list opened in. */
interface Made<P extends Page> {
  readonly page: P;
  /** Whether it loads now, and whether its last load failed. */
  readonly state: () => { readonly loading: boolean; readonly failed: boolean };
  /** What the tab shows by now, or nothing once it is gone. */
  readonly now: () => Shown<P> | undefined;
  /** How the person took it since, if they did. */
  readonly left: () => ReturnType<Uses["why"]>;
  /** Closes the tab, unless it stood there before or the person used it. */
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
  /** Watches the page that opened `address` for the person's use of it. */
  readonly uses: (page: P, address: string) => Uses;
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

interface ListWays<T extends ListTab, P extends Page> {
  readonly standsIn: (profile: string) => Promise<void>;
  readonly shownOn: (tab: T, on: Pick<Shown<P>, "page" | "title">) => Shown<P>;
}

interface Opened {
  readonly address: string;
  readonly uses: Uses;
}

/** The tabs looks opened, each for the address of its list, until the person uses one. */
function openedTabs(isThere: (id: number) => boolean) {
  const opened = new Map<number, Opened>();
  const forgets = (id: number) => {
    opened.get(id)?.uses.end();
    opened.delete(id);
  };
  return {
    /** Notes the tab `id`, and forgets each that is gone. Those of other profiles stay open. */
    notes: (id: number, of: Opened) => {
      for (const one of opened.keys()) if (one === id || !isThere(one)) forgets(one);
      opened.set(id, of);
    },
    closes: async (tab: ListTab, id: number) => {
      await tab.close(id);
      forgets(id);
    },
    /** The tab among `ids` that opened `address`, and that nobody used since. */
    unused: (address: string, ids: readonly number[]): number | undefined =>
      ids.find((id) => {
        const tab = opened.get(id);
        return tab?.address === address && tab.uses.why() === undefined;
      }),
  };
}

const opensLists = <T extends ListTab, P extends Page>(
  { tabs, follow, states, pageOf, uses }: Tabs<T, P>,
  { standsIn, shownOn }: ListWays<T, P>,
): FindTabs<P>["openList"] => {
  const opened = openedTabs((id) => pageOf(id) !== undefined);
  return async (address, profile, how) => {
    const url = addressToOpen(address);
    if (url === undefined) return undefined;
    await standsIn(profile);
    const tab = tabs.persons(undefined);
    follow();
    const names = () => states.get(tab)?.tabs ?? [];
    const at = (id: number | undefined) => names().findIndex((name) => name.id === id);
    const before = names().map(({ id }) => id);
    const seen = names()[states.get(tab)?.shown ?? 0];
    const old = opened.unused(url.href, before);
    // One they look at stays as it is, also when nobody used it yet.
    const again = old === seen?.id ? undefined : old;
    const staysOn = how !== "on show" && seen?.address !== "" && seen?.id !== how.after;
    const isNew = (id: number) => !before.includes(id);
    // With no new tab it opens in the one that was on show.
    const opensAt = () =>
      again ?? names().find(({ id }) => isNew(id))?.id ?? seen?.id ?? tab.page.id;
    /** Hears of a press while the page still opens, when its moves are none of the person's. */
    let early: Uses | undefined;
    let opens = false;
    await lists.holds(tab, address, async () => {
      if (again !== undefined) tab.show(at(again));
      const opening =
        again === undefined ? opensIn(states, tab, url) : tab.open(url).then(() => true);
      // The new page is on show at once, so theirs comes back before anything is drawn.
      if (staysOn && at(seen?.id) >= 0) tab.show(at(seen?.id));
      const making = at(opensAt()) < 0 ? undefined : pageOf(opensAt());
      early = making && uses(making, url.href);
      opens = await opening;
    });
    const own = opensAt();
    const page = at(own) < 0 ? undefined : pageOf(own);
    const pressed = early?.why() === "taken" ? "taken" : undefined;
    early?.end();
    if (!opens || page === undefined) return undefined;
    const since = uses(page, url.href);
    const used: Uses = { why: () => pressed ?? since.why(), end: since.end };
    opened.notes(own, { address: url.href, uses: used });
    // The look opened it, nobody used it, and the new one took its place on show.
    const isFree = old !== undefined && opened.unused(url.href, [old]) === old;
    if (isFree && again === undefined && !staysOn && old !== tab.page.id)
      await opened.closes(tab, old);
    return {
      page,
      state: () => {
        const { loading = false, failed = false } = names()[at(own)] ?? {};
        return { loading, failed };
      },
      left: used.why,
      now: () => {
        const name = names()[at(own)];
        return name && shownOn(tab, { page, title: name.title });
      },
      closes: async () => {
        if (isNew(own) && used.why() === undefined && at(own) >= 0) await opened.closes(tab, own);
      },
    };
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
    openList: opensLists(options, { standsIn, shownOn }),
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
