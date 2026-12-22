// Whether a turn's agent has one of the browser's tabs now, so a box its page opens is the agent's
// and not the person's (ARCHITECTURE §4.3). Shared by the runs and the browser, as tabOwners is.
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { Runs } from "./job-tools.ts";

/** Whether the turn each application's agent last took its tabs with still has them. */
const onTab = new Map<number, () => boolean>();

/**
 * The agent of `application`'s turn at work was handed its task with the tab's tools. It has the
 * application's tabs until the turn ends or is told to stop, as another may follow it, or until the
 * tab is the person's.
 */
export function agentTakes(
  runs: Pick<Runs, "working" | "stoppedBy" | "driven">,
  application: number,
): void {
  const turn = runs.working.get(application);
  if (turn === undefined) return;
  onTab.set(application, () => {
    const works = runs.working.get(application) === turn && turn.pollUnsafe() === undefined;
    const persons = runs.driven.get(application)?.owner.isPersons() === true;
    return works && !runs.stoppedBy.has(turn) && !persons;
  });
}

/** Whether a turn's agent has tab `tabId`. A tab of no application is the person's. */
export function agentHas(tabId: number): boolean {
  const application = tabOwners.ownerOf(tabId);
  return application !== undefined && onTab.get(application)?.() === true;
}
