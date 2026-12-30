// Whether a turn's agent has one of the browser's tabs now, so a box its page opens is the agent's
// and not the person's (ARCHITECTURE §4.3). Shared by the runs and the browser, as tabOwners is.
import type { TabOwner } from "@applycalm/browser-engine/owner";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { FillTurnSchema } from "../shared/job.ts";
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
  const has = () => {
    const works = runs.working.get(application) === turn && turn.pollUnsafe() === undefined;
    const persons = runs.driven.get(application)?.owner.isPersons() === true;
    return works && !runs.stoppedBy.has(turn) && !persons;
  };
  onTab.set(application, has);
  // The next turn may have the tabs by the time this one is over.
  turn.addObserver(() => {
    if (onTab.get(application) === has) onTab.delete(application);
  });
}

/**
 * Whether a turn of `application` is under way: from its watch or its run on, until its agent is
 * gone, so no other turn takes the tabs it may still move.
 */
export function worksOn(
  { driven, working, latestRun }: Pick<Runs, "driven" | "working" | "latestRun">,
  application: number,
): boolean {
  if (driven.has(application)) return true;
  const fiber = working.get(application);
  // A run begins before the fiber of its turn, while its tools go up.
  if (fiber === undefined) return latestRun.get(application)?.over.aborted === false;
  return fiber.pollUnsafe() === undefined;
}

/** What tells whether a turn is over, and the tabs it then has no more. */
export type OnTabs = Pick<Runs, "driven" | "working" | "latestRun"> & {
  readonly options: Pick<Runs["options"], "kept">;
};

/** The turn of `application` has its tabs no more, once no part of it is under way. */
export function leavesTabs(runs: OnTabs, application: number): void {
  if (!worksOn(runs, application)) runs.options.kept?.turnOver(application);
}

/** Whether a crash of its page ended the turn that drives `application`'s tab, whose harness exits. */
export function endedByCrash(runs: Parameters<typeof agentTakes>[0], application: number): boolean {
  const turn = runs.working.get(application);
  const drives = typeof runs.driven.get(application)?.run === "number";
  return drives && turn !== undefined && runs.stoppedBy.get(turn) === "tabCrashed";
}

/** A move of the first tab `tab` from the browser bar, where Reload names itself. */
interface BarMove {
  readonly tab: number;
  readonly named?: "reload" | undefined;
}

/** Take control names its fill, and the browser bar the tab it moves. */
export type Moved = typeof FillTurnSchema.Type | BarMove;

/**
 * Whether `move`, the person's, takes the turn of `application` from its agent, whose tab `owner`
 * tells of. A Reload once a crash ended the turn takes the tab alone, so an answer to the turn's
 * question still goes on with the form. What they do in the tab after it takes the turn all the same.
 */
export function takesTurn(
  runs: Pick<Runs, "working" | "stoppedBy" | "driven" | "control">,
  application: number,
  owner: Pick<TabOwner, "isPersons">,
  move: Moved,
): boolean {
  if (!endedByCrash(runs, application)) return !owner.isPersons();
  if ("tab" in move && move.named === "reload") return false;
  return !owner.isPersons() || runs.control.get(application)?.owner === "agent";
}

/**
 * Whether a turn's agent has tab `tabId`. One of no application, or one the person opened, is the
 * person's.
 */
export function agentHas(tabId: number): boolean {
  if (tabOwners.isOwn(tabId)) return false;
  const application = tabOwners.ownerOf(tabId);
  return application !== undefined && onTab.get(application)?.() === true;
}
