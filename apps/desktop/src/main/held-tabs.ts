// What the held lines ask of the runs' turns (ARCHITECTURE §4.4): which application's line shows a
// form held on a tab, and the tab given to the person for it.
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { givePersonTab, type Runs, sentByPerson } from "./job-tools.ts";

/** The application whose line shows a form held now on `tabId`, given the last primary-tab user. */
export function heldFor(
  runs: Pick<Runs, "driven" | "working">,
  lastUser: number | undefined,
  tabId?: number,
): number | undefined {
  if (tabId !== undefined && tabOwners.isChild(tabId)) {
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

/** What the held lines ask of the turns, the last tab user read from `lastUser`. */
export function heldTabs(runs: Runs, lastUser: () => number | undefined) {
  return {
    heldFor: (tabId?: number) => heldFor(runs, lastUser(), tabId),
    givePersonTab: (id?: number, tabId?: number) => givePersonTab(runs, id, tabId),
    sentByPerson: (application: number) => sentByPerson(runs, application),
  };
}
