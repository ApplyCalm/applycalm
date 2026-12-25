// When a phone may press Try again (ARCHITECTURE §8). The person at the computer presses it with the
// tab before them. A phone cannot see the tab, so its press takes no form or page from the person.
import { type DueTurn, dueTurn } from "@applycalm/core/fit";
import { pageWaitsAfter } from "@applycalm/core/page-waits";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { leftToPerson } from "@applycalm/core/resume";
import type { JobView } from "../shared/job.ts";
import { linkOnly, searchModelOf } from "../shared/shown-agent.ts";
import { Refused } from "./asker.ts";
import type { HeldLines } from "./held-lines.ts";
import type { Asked } from "./fill-control.ts";
import type { Current } from "./job-run.ts";
import type { Workspace } from "./workspace.ts";

// The search goes on to a turn that opens the page it found.
const IN_THE_TAB: ReadonlySet<DueTurn> = new Set<DueTurn>(["search", "job", "fill"]);

const takesTab = async (workspace: Workspace, application: number) =>
  IN_THE_TAB.has(await workspace(dueTurn(application)));

/** What the tab a turn would take says now. The runs keep the rest, also after a restart. */
export interface TabNow {
  /** The application that used the tab last, where every application shares one. */
  readonly user: number | undefined;
  /** Whether a form that turn would drop waits for Send it. */
  readonly formHeld: boolean;
  /** Whether the person has `application`'s tab, by more than their Stop. */
  readonly persons: (application: number) => boolean;
}

interface Tab {
  readonly held: Pick<HeldLines, "any" | "formsOf">;
  readonly runs: {
    readonly tabUser: () => number | undefined;
    readonly personHasTab: (application: number) => boolean;
    /** The line, which is there where a page that waits for the person keeps a tab of its own. */
    readonly line?: unknown;
  };
}

/**
 * The tab of `application` where a page that waits for the person keeps its own. No other form is
 * in it, and a turn never takes the tab of another application (held-tabs.ts).
 */
export const ownTab = (
  application: number,
  formsOf: HeldLines["formsOf"],
  persons: TabNow["persons"],
): TabNow => ({ user: undefined, formHeld: formsOf(application).size > 0, persons });

/** The tab a turn of `application` would take, as it is now. */
export const tabNow = ({ held, runs }: Tab, application: number): TabNow =>
  runs.line === undefined
    ? { user: runs.tabUser(), formHeld: held.any(), persons: runs.personHasTab }
    : ownTab(application, held.formsOf, runs.personHasTab);

/**
 * Whether a turn of `application` in the tab would take it from the person: its own page, or the one
 * the tab's last user left there. The app keeps a takeover before a run began, and the runs the rest.
 */
async function takesFromPerson(workspace: Workspace, application: number, tab: TabNow) {
  if (tab.formHeld) return true;
  for (const id of new Set([application, tab.user ?? application]))
    if (tab.persons(id) || (await workspace(leftToPerson(id)))) return true;
  return false;
}

/**
 * What a phone's Try again on the application of `view` needs, or null while it is not there:
 * where the page has none, while it waits in the line, and while the person has the tab or a form
 * waits for their Send it.
 */
export async function phoneRetry(
  workspace: Workspace,
  view: JobView,
  tab: TabNow,
): Promise<PhoneJob["retry"]> {
  const { agent, application, turnDue, runs, heldOpen, heldWaiting } = view;
  const noLink = application.sourceUrl === null;
  if (view.working || view.goingOn || view.waitsInLine) return null;
  if (!turnDue || pageWaitsAfter(runs)) return null;
  if (heldOpen.length + heldWaiting.length > 0) return null;
  if (noLink && linkOnly(agent)) return null;
  const id = Number(application.id);
  if ((await takesTab(workspace, id)) && (await takesFromPerson(workspace, id, tab))) return null;
  return { searchModel: searchModelOf(agent, application.sourceUrl) };
}

/**
 * What each turn of a phone's Try again on `application` asks as it starts, if it takes the tab,
 * since the person can take the tab, or a form be held, while it waits. `tab` reads it.
 */
export function leavesTab(
  workspace: Workspace,
  application: number,
  tab: () => TabNow,
): Required<Pick<Asked, "stands" | "tabFree">> {
  let takes = true;
  return {
    stands: async () => {
      takes = await takesTab(workspace, application);
      return !takes || !(await takesFromPerson(workspace, application, tab()));
    },
    tabFree: () => {
      const { user, formHeld, persons } = tab();
      // A fill watches its own tab from here on, and a press there ends it as Take control does.
      const othersTab = user !== undefined && user !== application && persons(user);
      return !takes || !(formHeld || othersTab);
    },
  };
}

type Services = Tab & { readonly workspace: Workspace };

/** `current`, whose turns take no tab from the person at the computer. */
function leaving(services: Services, application: number, current: Current): Current {
  const { unsent, allowed, phone } = current;
  const tab = () => tabNow(services, application);
  const asks = { unsent, allowed, phone, ...leavesTab(services.workspace, application, tab) };
  return Object.assign(() => current(), asks);
}

/** `current` as it is for the computer, and one that leaves the person their tab for a phone. */
export const leavingTab = (services: Services, application: number, current: Current): Current =>
  current.phone === undefined ? current : leaving(services, application, current);

/**
 * `current` for a phone's Try again on the application of `view`, read just now. It fails when the
 * phone has no Try again by now.
 */
export async function phoneTries(
  services: Services,
  view: JobView,
  current: Current,
): Promise<Current> {
  const id = Number(view.application.id);
  if ((await phoneRetry(services.workspace, view, tabNow(services, id))) === null)
    throw new Refused("A phone cannot call tryJobAgain now.");
  return leaving(services, id, current);
}
