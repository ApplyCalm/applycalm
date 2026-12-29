// Which tabs a change of an application's browser profile closes, what opens in their place, and
// the change itself (ARCHITECTURE §4.1). profile-pages.ts gives it the browser.
import { type Asked, tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { TabState } from "../shared/browser.ts";
import type { ProfileCloses, ProfileKept } from "../shared/profile-calls.ts";
import type { GivesUp } from "./job-profile.ts";
import { isBlank } from "./tabs-told.ts";

/** A first tab with those its pages opened beside it. */
export interface TabSet {
  readonly page: { readonly id: number };
  readonly open: (address: URL) => Promise<void>;
  readonly openSource: (address: URL, application: number, asked?: string) => Promise<boolean>;
  readonly close: (id: number) => void;
}

interface Tabs<T> {
  readonly all: () => readonly T[];
  readonly onShow: (application: number | undefined, shows?: T) => T | undefined;
  readonly persons: (application: number | undefined) => T;
  readonly leave: (profile: string) => void;
}

/** What the browser tells of its tabs, and does with them. */
export interface TabsBrowser<T extends TabSet> {
  readonly tabs: Tabs<T>;
  /** What each set of tabs told last. */
  readonly states: ReadonlyMap<T, Pick<TabState, "tabs" | "shown">>;
  readonly now: () => T | undefined;
  readonly open: () => number | undefined;
  readonly follow: () => void;
  /** Makes a move of the person's in the tabs `tab`. */
  readonly byPerson: (move: () => void | Promise<void>, how: { readonly tab: T }) => Promise<void>;
  /** The address the first page of `tab` loads, "" while none is known, or nothing when it waits. */
  readonly loading: (tab: T) => string | undefined;
  /** Closes the first page of `tab`, which stays there for the next one. */
  readonly empty: (tab: T) => Promise<void>;
  /** What to open again for the page at `address` of the tab `id`, or nothing. */
  readonly again: (id: number, address: string) => string | undefined;
  /** Whether a form sent from one of the tabs `ids` has no answer yet. */
  readonly sending: (ids: readonly number[]) => boolean;
}

/** The tabs of an application: those that show its page, and each tab opened, wherever it stands. */
interface Found<T> {
  readonly from: T | undefined;
  readonly opened: readonly { readonly tab: T; readonly id: number; readonly blank: boolean }[];
}

/** The site at `address`, or nothing where a tab shows none. */
function siteAt(address: string | undefined): URL | undefined {
  const site = address === undefined ? null : URL.parse(address);
  return site?.protocol === "https:" || site?.protocol === "http:" ? site : undefined;
}

/** The application of a tab a page opened, or whose search result it shows, at work or not. */
export const whose = (id: number) =>
  tabOwners.ownerOf(id) ?? tabOwners.sourceOf(id) ?? tabOwners.lastOwnerOf(id);

/** The tabs of `application`, whose page `from` shows. */
function foundWith<T extends TabSet>(
  { tabs, states }: TabsBrowser<T>,
  from: T | undefined,
  application: number | undefined,
): Found<T> {
  const openedIn = (tab: T) =>
    (states.get(tab)?.tabs ?? []).flatMap((one) =>
      one.id === tab.page.id ? [] : [{ tab, id: one.id, blank: isBlank(one) }],
    );
  // Beside its page, a tab that was nobody's is its too, as one opened before it began.
  const own = from === undefined ? [] : openedIn(from);
  const mine = own.filter(({ id }) => [undefined, application].includes(whose(id)));
  // A tab a page of its opened can stand beside the page of another application by now.
  const apart = tabs.all().filter((tab) => tab !== from && application !== undefined);
  const others = apart.flatMap(openedIn).filter(({ id }) => whose(id) === application);
  return { from, opened: [...mine, ...others] };
}

interface Closing {
  readonly closes: ProfileCloses;
  /** What opens in the other profile. */
  readonly address: URL | undefined;
  /** The application whose search result it is there too. */
  readonly source: number | undefined;
  /** The page of a site card it was opened for. */
  readonly asked: Asked | undefined;
}

/** What a move of the tabs `found` closes, and what opens again: the page on show, or the first. */
function closingOf<T extends TabSet>(
  { states, loading, again }: TabsBrowser<T>,
  { from, opened }: Found<T>,
): Closing {
  const state = from && states.get(from);
  const at = state?.tabs[0]?.address ?? "";
  const first = from && { id: from.page.id, address: at === "" ? loading(from) : at };
  const shown = state?.tabs[state.shown];
  const beside = opened.some(({ id }) => id === shown?.id) && siteAt(shown?.address) !== undefined;
  const page = beside ? shown : first;
  const before = page?.address === undefined ? undefined : again(page.id, page.address);
  const address = siteAt(before);
  const answers = siteAt(page?.address) !== undefined;
  const instead = answers ? "answer" : "none";
  const opens = before === page?.address ? "again" : "before";
  // An empty tab the person opened closes too, and nothing is lost with it.
  const pages =
    opened.filter(({ blank }) => !blank).length + (first?.address === undefined ? 0 : 1);
  return {
    closes: {
      pages,
      others: pages > (page?.address === undefined ? 0 : 1),
      opens: address === undefined ? instead : opens,
    },
    address,
    source: beside && shown !== undefined ? tabOwners.sourceOf(shown.id) : undefined,
    asked: page && tabOwners.askedOn(page.id),
  };
}

export interface MovesTabs {
  /** What a change of the profile of `application`, or with none of a new one, closes now. */
  readonly closes: (application: number | undefined) => ProfileCloses;
  /** Whether a form sent from a tab `move` would close has no answer yet. */
  readonly sending: (application: number | undefined) => boolean;
  /**
   * Takes the pages of `application`, or with none of a new one, out of the profile they are in
   * once `change` gave it another. Answers with what opens the page on show there. When `givesUp`
   * says what keeps them by then, it takes the change back and answers with that.
   */
  readonly move: (
    application: number | undefined,
    change: () => Promise<() => Promise<void>>,
    givesUp: GivesUp,
  ) => Promise<ProfileKept | (() => Promise<void>)>;
}

export function movesTabs<T extends TabSet>(browser: TabsBrowser<T>): MovesTabs {
  const { tabs, now, open, follow, byPerson } = browser;
  const fromOf = (application: number | undefined) =>
    tabs.onShow(application, application === open() ? now() : undefined);
  const find = (application: number | undefined) =>
    foundWith(browser, fromOf(application), application);
  const sendingIn = ({ from, opened }: Found<T>) =>
    browser.sending([...(from ? [from.page.id] : []), ...opened.map(({ id }) => id)]);
  const reopens = (application: number | undefined, { address, source, asked }: Closing) =>
    async function reopen() {
      if (address === undefined) return;
      const tab = tabs.persons(application);
      follow();
      // A search result stays one, so nothing sent there counts as the application's. A form on the
      // page of a site card goes on counting.
      if (source !== undefined) await tab.openSource(address, source, asked?.address);
      else {
        // Marked before it loads, so what ends the mark meanwhile stands.
        if (asked !== undefined) tabOwners.markAsked(tab.page.id, asked);
        await byPerson(() => tab.open(address), { tab });
      }
    };
  return {
    closes: (application) => closingOf(browser, find(application)).closes,
    sending: (application) => sendingIn(find(application)),
    move: async (application, change, givesUp) => {
      const from = fromOf(application);
      const back = await change();
      // Looked for again, as a page can open a tab or send its form meanwhile.
      const found = foundWith(browser, from, application);
      const closing = closingOf(browser, found);
      const kept = givesUp(() => sendingIn(found));
      if (kept !== null) {
        await back();
        return kept;
      }
      for (const { tab, id } of found.opened) tab.close(id);
      if (from !== undefined) await browser.empty(from);
      follow();
      return reopens(application, closing);
    },
  };
}
