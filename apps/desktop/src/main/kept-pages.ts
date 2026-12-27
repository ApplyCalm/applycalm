// The browser's answers to what the runs ask of the tabs: those a turn works in, with the agent's on
// show as it takes them, and the page Hand back gives.
import type { BrowserTab } from "@applycalm/browser-engine/tab";
import type { KeptPages, KeptTabs } from "./kept-tabs.ts";
import { looksAt, type States } from "./tabs-told.ts";

interface OnShow {
  readonly tabs: KeptTabs<BrowserTab>;
  readonly states: States;
  readonly now: () => BrowserTab | undefined;
  readonly open: () => number | undefined;
  /** Shows the tabs the open application has now. */
  readonly follow: () => void;
  readonly onFirst: (tab: BrowserTab) => boolean;
}

/** What the runs ask of the tabs. `turned` hears that the agent has others to work in. */
export const keptPages = (
  { tabs, now, open, follow, onFirst, states }: OnShow,
  turned: () => void,
): KeptPages => ({
  room: tabs.room,
  waiting: tabs.waiting,
  holders: tabs.holders,
  take: (application) => {
    const before = tabs.of(application);
    tabs.take(application);
    follow();
    // A page the person opened to look at, as from the site card, would hide the one filled.
    const tab = tabs.of(application);
    // So would one left on show as the person closed the first, or by the application before.
    const hides = (one: BrowserTab) =>
      one !== before || looksAt(states, one) || states.get(one)?.emptied === true;
    if (tab !== undefined && hides(tab)) tab.show(0);
    turned();
  },
  given: (id) => {
    const shows = id === open() ? now() : undefined;
    const own = tabs.onShow(id, shows);
    // The agent works in the first tab alone, so the person sees it take over there, also once they
    // come back to an application they gave from their phone.
    if (own !== undefined && !onFirst(own)) own.show(0);
    // A tab whose page the person closed gives no page, so the turn opens its own.
    return own !== undefined && states.get(own)?.emptied ? undefined : tabs.given(id, shows);
  },
  agentTabs: tabs.agentTabs,
  showsAgents: () => now() !== undefined && now() === tabs.made(),
});
