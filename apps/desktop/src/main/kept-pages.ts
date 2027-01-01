// The browser's answers to what the runs ask of the tabs: those a turn works in, on show as it takes
// them where its application is open, and the page Hand back gives.
import type { BrowserTab } from "@applycalm/browser-engine/tab";
import type { WebContents } from "electron";
import { showsList } from "./find-tabs.ts";
import { mostKept } from "./kept-limit.ts";
import type { KeptPages, KeptTabs, TabSets } from "./kept-tabs.ts";
import { holdsMore, looksAt, looksIn, ownPages, type States } from "./tabs-told.ts";
import { memoryOf } from "./test-run.ts";
import { heldFor, undoing } from "./undo-pages.ts";

interface OnShow {
  readonly tabs: KeptTabs<BrowserTab>;
  readonly states: States;
  readonly now: () => BrowserTab | undefined;
  readonly open: () => number | undefined;
  readonly onFirst: (tab: BrowserTab) => boolean;
}

interface Taking extends Pick<OnShow, "tabs" | "states"> {
  /** Shows the tabs the open application has now. */
  readonly follow: () => void;
}

/** Gives a turn its tabs, and answers with the page of the first. `turned` hears of it. */
export const turnsTab =
  ({ tabs, follow, states }: Taking, turned: () => void) =>
  (application: number): WebContents => {
    const before = tabs.of(application);
    const { page } = tabs.take(application);
    follow();
    // A page the person opened to look at, as from the site card, would hide the one filled.
    const tab = tabs.of(application);
    // So would one left on show as the person closed the first, or by the application before.
    const hides = (one: BrowserTab) =>
      one !== before || looksAt(states, one) || states.get(one)?.emptied === true;
    if (tab !== undefined && hides(tab)) tab.show(0);
    turned();
    return page;
  };

/** What the runs ask of the tabs. */
export const keptPages = ({ tabs, now, open, onFirst, states }: OnShow): KeptPages => ({
  room: tabs.room,
  waiting: tabs.waiting,
  holders: tabs.holders,
  given: (id) => {
    const shows = id === open() ? now() : undefined;
    const own = tabs.onShow(id, shows);
    // The agent works in the first tab alone, so the person sees it take over there, also once they
    // come back to an application they gave from their phone.
    if (own !== undefined && !onFirst(own)) own.show(0);
    // A tab whose page the person closed gives no page, so the turn opens its own.
    return own !== undefined && states.get(own)?.emptied ? undefined : tabs.given(id, shows);
  },
  turnsTabs: tabs.turnsTabs,
  turnIn: tabs.turnIn,
  turnOver: tabs.turnOver,
  shown: () => now()?.page.id,
});

type Facts = Omit<TabSets<BrowserTab>, "open" | "close" | "profileOf">;

interface Asked {
  /** Whether Undo can take back the archive of `application`. */
  readonly undoes: (application: number) => boolean;
  /** The application the person is at (open-now.ts). */
  readonly at: () => number | undefined;
}

/** What the tabs kept for later are told by. */
export const factsOf = (states: States, { undoes, at }: Asked): Facts => ({
  most: mostKept(memoryOf(process.env, APPLYCALM_TEST_BUILD)),
  alone: (tab) => !holdsMore(states, tab),
  // A list of jobs stays as a page looked at does, while the applications made from it work, and so
  // does a page in a tab the person opened.
  looked: (tab) => showsList(states, tab) || looksIn(states)(tab) || ownPages(states, tab),
  undoing: (tab) => undoing(states, undoes, tab),
  held: (tab, by) => tab.held() || heldFor(states, { at: at(), by }, tab),
  given: (tab, to) => {
    tab.closeOtherSources(to);
    tab.closeOtherOwn(to);
  },
});
