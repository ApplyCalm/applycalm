// What the held lines ask of the runs' turns (ARCHITECTURE §4.4): which application's line shows a
// form held on a tab, and the tab given to the person for it.
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { holdsPage } from "./fill-control.ts";
import { browserActivityOf, givePersonTab, refresh, type Runs, sentByPerson } from "./job-tools.ts";
import { type KeptPages, waitsApart } from "./kept-tabs.ts";

/** The application whose line shows a form held now on `tabId`, given the last primary-tab user. */
export function heldFor(
  runs: Pick<Runs, "driven" | "working">,
  lastUser: number | undefined,
  tabId?: number,
  kept?: KeptPages,
): number | undefined {
  if (tabId !== undefined && (tabOwners.isChild(tabId) || waitsApart(kept, tabId))) {
    const owner = tabOwners.ownerOf(tabId);
    if (owner === undefined) return undefined;
    return !runs.working.has(owner) || typeof runs.driven.get(owner)?.run === "number"
      ? owner
      : undefined;
  }
  for (const [application, driven] of runs.driven) {
    if (typeof driven.run === "number") return application;
  }
  return runs.working.size === 0 ? lastUser : undefined;
}

export interface HeldTabs {
  /**
   * The application whose line shows a form the guard refused now (ARCHITECTURE §4.4): the one
   * whose turn drives the tab, or, while no turn works, the one whose turn last used it. Undefined
   * while a turn that never drives the tab works, a fit or tailoring turn or a job link's before
   * its handoff, so the form is cancelled.
   */
  readonly heldFor: (tabId?: number) => number | undefined;
  /** Gives the person the tab `application`'s turn drives (or all when omitted), for a form on `tabId`. */
  readonly givePersonTab: (application?: number, tabId?: number) => void;
  /** Gives the person the tab of `application`'s turn still starting, as their Send it does. */
  readonly sentByPerson: (application: number) => void;
  /** Whether the person has `application`'s tab since its last turn, by more than their Stop. */
  readonly personHasTab: (application: number) => boolean;
}

/** What the browser and its pane ask of the turns. */
export interface PagesKept {
  /** Who drives the tabs on show. */
  readonly browserActivity: () => ReturnType<typeof browserActivityOf>;
  /** Whether the page of `application` waits for the person, so its tabs are no other's to use. */
  readonly holdsPage: (application: number) => boolean;
  /** The pane shows the tabs of `application` now, so the page asks again who drives them. */
  readonly tabsSwitched: (application: number) => void;
}

export const pagesKept = (runs: Runs): PagesKept => ({
  browserActivity: () => {
    runs.options.checkActivity?.();
    // The tabs of an application that waits are the person's, whoever works beside them.
    return runs.options.kept?.showsAgents() === false ? "person" : browserActivityOf(runs);
  },
  holdsPage: (application) => holdsPage(runs, application),
  tabsSwitched: (application) => refresh(runs.options, application),
});

/**
 * What the held lines ask of the turns, the last tab user read from `lastUser`. `used` hears that
 * the page of an application is the person's again.
 */
export function heldTabs(
  runs: Runs,
  lastUser: () => number | undefined,
  used?: (application: number) => void,
): HeldTabs {
  return {
    heldFor: (tabId?: number) => heldFor(runs, lastUser(), tabId, runs.options.kept),
    givePersonTab: (id?: number, tabId?: number) => givePersonTab(runs, id, tabId),
    sentByPerson: (application: number) => {
      sentByPerson(runs, application);
      used?.(application);
    },
    personHasTab: (application: number) => {
      const control = runs.control.get(application);
      return control?.owner === "person" && control.stopped !== true;
    },
  };
}
