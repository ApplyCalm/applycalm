// When a phone may press Try again (ARCHITECTURE §8). The person at the computer presses it with the
// tab before them. A phone cannot see the tab, so its press takes no form or page from the person.
import { type DueTurn, dueTurn } from "@applycalm/core/fit";
import { pageWaitsAfter } from "@applycalm/core/page-waits";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { leftToPerson } from "@applycalm/core/resume";
import type { JobView } from "../shared/job.ts";
import { linkOnly } from "../shared/shown-agent.ts";
import { Refused } from "./asker.ts";
import type { HeldLines } from "./held-lines.ts";
import type { Current } from "./job-run.ts";
import type { Workspace } from "./workspace.ts";

// The search goes on to a turn that opens the page it found.
const IN_THE_TAB: ReadonlySet<DueTurn> = new Set<DueTurn>(["search", "job", "fill"]);

const takesTab = async (workspace: Workspace, application: number) =>
  IN_THE_TAB.has(await workspace(dueTurn(application)));

/** What the tab says now. The runs keep the rest, also after the app started again. */
export interface TabNow {
  /** The application that used the tab last. */
  readonly user: number | undefined;
  /** Whether a form of any application waits for Send it, as the next turn in the tab drops each. */
  readonly formHeld: boolean;
  /** Whether the person has `application`'s tab, by more than their Stop. */
  readonly persons: (application: number) => boolean;
}

interface Tab {
  readonly held: Pick<HeldLines, "any">;
  readonly runs: {
    readonly tabUser: () => number | undefined;
    readonly personHasTab: (application: number) => boolean;
  };
}

export const tabNow = ({ held, runs }: Tab): TabNow => ({
  user: runs.tabUser(),
  formHeld: held.any(),
  persons: runs.personHasTab,
});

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
 * where the page has none, and while the person has the tab or a form waits for their Send it.
 */
export async function phoneRetry(
  workspace: Workspace,
  view: JobView,
  tab: TabNow,
): Promise<PhoneJob["retry"]> {
  const { agent, application, turnDue, runs, heldOpen, heldWaiting } = view;
  const noLink = application.sourceUrl === null;
  if (view.working || view.goingOn || !turnDue || pageWaitsAfter(runs)) return null;
  if (heldOpen.length + heldWaiting.length > 0) return null;
  if (noLink && linkOnly(agent)) return null;
  const id = Number(application.id);
  if ((await takesTab(workspace, id)) && (await takesFromPerson(workspace, id, tab))) return null;
  return { searchModel: noLink && (agent.openCode || agent.cli) ? agent.model : null };
}

/**
 * `current` for a phone's Try again on the application of `view`, read just now. It fails when the
 * phone has no Try again by now. Each turn that follows asks again as it starts, if it takes the
 * tab, since the person can take the tab, or a form be held, while it waits.
 */
export async function phoneTries(
  services: Tab & { readonly workspace: Workspace },
  view: JobView,
  current: Current,
): Promise<Current> {
  const { workspace } = services;
  if ((await phoneRetry(workspace, view, tabNow(services))) === null)
    throw new Refused("A phone cannot call tryJobAgain now.");
  const id = Number(view.application.id);
  let takes = true;
  const { unsent, allowed } = current;
  return Object.assign(() => current(), {
    unsent,
    allowed,
    stands: async () => {
      takes = await takesTab(workspace, id);
      return !takes || !(await takesFromPerson(workspace, id, tabNow(services)));
    },
    tabFree: () => {
      const { user, formHeld, persons } = tabNow(services);
      // A fill watches its own tab from here on, and a press there ends it as Take control does.
      const othersTab = user !== undefined && user !== id && persons(user);
      return !takes || !(formHeld || othersTab);
    },
  });
}
