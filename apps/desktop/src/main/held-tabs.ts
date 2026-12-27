// What the held lines ask of the runs' turns (ARCHITECTURE §4.4): which application's line shows a
// form held on a tab, and the tab given to the person for it.
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { PagesHand } from "@applycalm/core/attention";
import type { BrowserActivity } from "../shared/job.ts";
import { barMoved, holdsPage } from "./fill-control.ts";
import { browserActivityOf } from "./browser-activity.ts";
import { givePersonTab, refresh, type Runs, sentByPerson } from "./job-tools.ts";
import { type KeptPages, waitsApart } from "./kept-tabs.ts";

/**
 * The application whose page the agent's own tab shows, where each has a tab. A turn that opens no
 * page takes no tab, and one about to open its page has the tab before it binds it.
 */
const agentsPageOf = (kept: KeptPages | undefined): number | undefined => {
  const first = kept?.agentTabs()[0];
  return first === undefined ? undefined : tabOwners.ownerOf(first);
};

/** The application whose line shows a form held now on `tabId`, given the last primary-tab user. */
export function heldFor(
  runs: Pick<Runs, "driven" | "working">,
  lastUser: number | undefined,
  tabId?: number,
  kept?: KeptPages,
): number | undefined {
  // No turn has a tab the person opened, so its form waits for them whatever the agent does.
  if (tabId !== undefined && apart(tabId)) return tabOwners.ownerOf(tabId);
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
  const owner = tabId === undefined ? undefined : agentsPageOf(kept);
  if (owner !== undefined) return runs.working.has(owner) ? undefined : owner;
  return runs.working.size === 0 ? lastUser : undefined;
}

export interface HeldTabs extends PagesKept {
  /**
   * The application whose line shows a form the guard refused now (ARCHITECTURE §4.4): the one
   * whose turn drives the tab, or, while no turn works, the one whose turn last used it. Undefined
   * while a turn that never drives the tab works, a fit or tailoring turn or a job link's before
   * its handoff, so the form is cancelled.
   */
  readonly heldFor: (tabId?: number) => number | undefined;
  /**
   * Gives the person the tab `application`'s turn drives (or all when omitted), for a form on `tabId`.
   * One in a tab they opened takes nothing from the agent, which works on in the first.
   */
  readonly givePersonTab: (application?: number, tabId?: number) => void;
  /** Gives the person the tab of `application`'s turn still starting, as their Send it on `tabId` does. */
  readonly sentByPerson: (application: number, tabId?: number) => void;
  /** Whether the person has `application`'s tab since its last turn, by more than their Stop. */
  readonly personHasTab: (application: number) => boolean;
  /** How they came to a page of it they have now, by the same rule. */
  readonly pagesHand: (application: number) => PagesHand | undefined;
}

/** What the browser and its pane ask of the turns. */
interface PagesKept {
  /**
   * Whether no turn is at work in the agent's tabs, or the one that drives them gave them to the
   * person: they took them, the agent handed them over, or a button the guard refused did. A turn
   * that does not drive its tab still counts, as a first turn moves it without driving it.
   */
  readonly personDrives: () => boolean;
  /** Who drives the tabs on show. */
  readonly browserActivity: () => ReturnType<typeof browserActivityOf>;
  /** Who drives the tab `tabId`, whichever tabs are on show, for the person's phone. */
  readonly tabActivity: (tabId: number) => BrowserActivity;
  /** Whether the page of `application` waits for the person, so its tabs are no other's to use. */
  readonly holdsPage: (application: number) => boolean;
  /** The person moved the first tab of `application` from the bar, where no agent works. */
  readonly keptTabMoved: (application: number) => void;
  /** The pane shows the tabs of `application` now, so the page asks again who drives them. */
  readonly tabsSwitched: (application: number) => void;
}

type OnTabs = Parameters<typeof browserActivityOf>[0] & {
  readonly options: Pick<Runs["options"], "kept" | "changed">;
};

/**
 * Who drives the agent's tabs. While a turn that took none works, their page is as it was left.
 * `asks` tells whether a card of an application waits for the person.
 */
function agentsActivity(
  runs: OnTabs,
  asks: (application: number) => boolean = () => false,
): BrowserActivity {
  const { kept } = runs.options;
  const owner = agentsPageOf(kept);
  // A card can wait beside a page of nobody's, which says nothing of the application it is of.
  const waits = (application: number) =>
    (kept === undefined || owner === application) && asks(application);
  const left = owner !== undefined && !runs.working.has(owner) && runs.driven.size === 0;
  return left && runs.working.size > 0 ? "person" : browserActivityOf(runs, waits);
}

export function personDrives(runs: OnTabs): boolean {
  const activity = agentsActivity(runs);
  return activity === "person" || activity === "idle";
}

export const pagesKept = (runs: Runs): PagesKept => ({
  personDrives: () => personDrives(runs),
  browserActivity: () => {
    runs.options.checkActivity?.();
    // The tabs of any other application are the person's, whoever works beside them.
    if (runs.options.kept?.showsAgents() !== false)
      return agentsActivity(runs, (id) => runs.approvals.waitingApprovals(id).length > 0);
    return browserActivityOf(runs) === "idle" ? "idle" : "person";
  },
  tabActivity: (tabId) => (waitsApart(runs.options.kept, tabId) ? "person" : agentsActivity(runs)),
  holdsPage: (application) => holdsPage(runs, application),
  keptTabMoved: (application) => barMoved(runs, application),
  tabsSwitched: (application) => refresh(runs.options, application),
});

/** Whether the person has `application`'s tab since its last turn, by more than their Stop. */
export function personHasTab(runs: Pick<Runs, "control">, application: number): boolean {
  const control = runs.control.get(application);
  return control?.owner === "person" && control.stopped !== true;
}

/** How the person came to the page of `application` they have since its last turn, if they do. */
function pagesHand(runs: Pick<Runs, "control">, application: number): PagesHand | undefined {
  if (runs.control.get(application)?.refused === true) return "refused";
  return personHasTab(runs, application) ? "taken" : undefined;
}

/** Whether `tabId` is one the person opened, where no turn works. */
const apart = (tabId?: number) => tabId !== undefined && tabOwners.isOwn(tabId);

/**
 * What the held lines ask of the turns, the last tab user read from `lastUser`. `used` hears that
 * the person sent a form of an application, whose page is theirs again.
 */
export function heldTabs(
  runs: Runs,
  lastUser: () => number | undefined,
  used?: (application: number, sent: "sent") => void,
): HeldTabs {
  return {
    ...pagesKept(runs),
    heldFor: (tabId?: number) => heldFor(runs, lastUser(), tabId, runs.options.kept),
    givePersonTab: (id?: number, tabId?: number) => {
      if (!apart(tabId)) givePersonTab(runs, id, tabId);
    },
    sentByPerson: (application: number, tabId?: number) => {
      if (apart(tabId)) return;
      sentByPerson(runs, application);
      used?.(application, "sent");
    },
    personHasTab: (application: number) => personHasTab(runs, application),
    pagesHand: (application: number) => pagesHand(runs, application),
  };
}
