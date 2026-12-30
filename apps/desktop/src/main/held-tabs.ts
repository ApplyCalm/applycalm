// What the held lines ask of the runs' turns (ARCHITECTURE §4.4): which application's line shows a
// form held on a tab, and the tab given to the person for it.
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { PagesHand } from "@applycalm/core/attention";
import type { BrowserActivity } from "../shared/job.ts";
import { holdsPage } from "./fill-control.ts";
import { type Activity, browserActivityOf } from "./browser-activity.ts";
import { givePersonTab, refresh, type Runs, sentByPerson } from "./job-tools.ts";
import type { KeptPages } from "./kept-tabs.ts";

/**
 * The application whose line shows a form held now on `tabId`. The `lastUser` of the one tab all
 * share stands for its owner where no tabs are `kept`.
 */
export function heldFor(
  runs: Pick<Runs, "driven" | "working">,
  lastUser: number | undefined,
  tabId?: number,
  kept?: Pick<KeptPages, "turnIn">,
): number | undefined {
  const drives = (application: number) => typeof runs.driven.get(application)?.run === "number";
  // No turn has a tab the person opened, so its form waits for them whatever the agent does.
  if (tabId !== undefined && apart(tabId)) return tabOwners.ownerOf(tabId);
  if (tabId !== undefined && (kept !== undefined || tabOwners.isChild(tabId))) {
    // A turn has its first tab before it binds it.
    const turn = tabOwners.isChild(tabId) ? undefined : kept?.turnIn(tabId);
    if (turn !== undefined && drives(turn)) return turn;
    const owner = tabOwners.ownerOf(tabId);
    if (owner === undefined) return undefined;
    return !runs.working.has(owner) || drives(owner) ? owner : undefined;
  }
  const driving = [...runs.driven.keys()].find(drives);
  if (driving !== undefined) return driving;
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
   * Gives the person the tab `application`'s turn drives (or all when omitted), for a form on
   * `tabId`. One in a tab they opened takes nothing from the agent, which works on in the first.
   */
  readonly givePersonTab: (application?: number, tabId?: number) => void;
  /** Gives the person the tab of `application`'s turn still starting, as they send a form on `tabId`. */
  readonly sentByPerson: (application: number, tabId?: number) => void;
  /** Whether the person has `application`'s tab since its last turn, by more than their Stop. */
  readonly personHasTab: (application: number) => boolean;
  /** How they came to a page of it they have now, by the same rule. */
  readonly pagesHand: (application: number) => PagesHand | undefined;
}

/** What the browser and its pane ask of the turns. */
interface PagesKept {
  /**
   * Whether no turn is at work in the tab `tabId`, or the one that drives it gave it to the person:
   * they took it, the agent handed it over, or a button the guard refused did. A turn that does not
   * drive its tab still counts, as a first turn moves it without driving it.
   */
  readonly personDrives: (tabId: number) => boolean;
  /** Who drives the tabs on show. */
  readonly browserActivity: () => ReturnType<typeof browserActivityOf>;
  /** Who drives the tab `tabId`, whichever tabs are on show, for the person's phone. */
  readonly tabActivity: (tabId: number) => BrowserActivity;
  /** Whether the page of `application` waits for the person, so its tabs are no other's to use. */
  readonly holdsPage: (application: number) => boolean;
  /**
   * Whether a turn of `application` is under way: from its watch or its run on, until its agent is
   * gone, so no other turn takes the tabs it may still move.
   */
  readonly worksOn: (application: number) => boolean;
  /** The pane shows the tabs of `application` now, so the page asks again who drives them. */
  readonly tabsSwitched: (application: number) => void;
}

type OnTabs = Activity & { readonly options: Pick<Runs["options"], "kept" | "changed"> };

/**
 * Who drives the tab `tabId`, or the tabs on show if they show none: the turn that took it, or else
 * the person, whoever works beside it. `asks` tells whether a card of an application waits for them.
 */
function activityIn(
  runs: OnTabs,
  tabId: number | undefined,
  asks: (application: number) => boolean = () => false,
): BrowserActivity {
  const { kept } = runs.options;
  if (kept === undefined) return browserActivityOf(runs, asks);
  const turn = tabId === undefined ? undefined : kept.turnIn(tabId);
  const owner = tabId === undefined ? undefined : tabOwners.ownerOf(tabId);
  // A card can wait beside a page of nobody's, which says nothing of the application it is of.
  const waits = (application: number) => owner === application && asks(application);
  return browserActivityOf(runs, waits, (application) => application === turn);
}

export function personDrives(runs: OnTabs, tabId: number): boolean {
  const activity = activityIn(runs, tabId);
  return activity === "person" || activity === "idle";
}

function worksOn(
  { driven, working, latestRun }: Pick<Runs, "driven" | "working" | "latestRun">,
  application: number,
): boolean {
  if (driven.has(application)) return true;
  const fiber = working.get(application);
  // A run begins before the fiber of its turn, while its tools go up.
  if (fiber === undefined) return latestRun.get(application)?.over.aborted === false;
  return fiber.pollUnsafe() === undefined;
}

export const pagesKept = (runs: Runs): PagesKept => ({
  personDrives: (tabId) => personDrives(runs, tabId),
  browserActivity: () => {
    runs.options.checkActivity?.();
    const asks = (id: number) => runs.approvals.waitingApprovals(id).length > 0;
    return activityIn(runs, runs.options.kept?.shown(), asks);
  },
  tabActivity: (tabId) => activityIn(runs, tabId),
  holdsPage: (application) => holdsPage(runs, application),
  worksOn: (application) => worksOn(runs, application),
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
