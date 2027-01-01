// What ends an application's turns from outside: the app's quit and the person's delete, for good,
// a crash of the page a turn works on, and a change of its browser profile.
import { dropForms } from "@applycalm/browser-engine/held";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { forgetTab, quitRuns, stopTurn } from "./job-cleanup.ts";
import { cancelWaiting, refresh, type Runs } from "./job-tools.ts";
import { type TabsGivenUp, tabsGivenUp } from "./job-profile.ts";
import type { JobLine } from "./job-line.ts";
import { type PageClosing, pageClosing } from "./job-page-close.ts";
import type { OneAtATime } from "./one-at-a-time.ts";
import { pageCrashed } from "./page-crash.ts";

export interface Endings extends TabsGivenUp, PageClosing {
  /** Ends every turn, waits until each one's end is kept, Codex gone, and starts none after. */
  readonly quit: () => Promise<void>;
  /**
   * The person's delete of `application`: its turn ends, no turn of it starts any more, and `erase`
   * runs once every end is kept. An `erase` that fails leaves the application free to go on. A
   * second delete of the same application ends as the first one does.
   */
  readonly remove: (application: number, erase: () => Promise<unknown>) => Promise<void>;
  /** The page of tab `tabId` crashed, so the turn whose agent works on it ends (ARCHITECTURE §9). */
  readonly pageCrashed: (tabId: number) => void;
}

async function removeJob(
  runs: Runs,
  starting: OneAtATime,
  application: number,
  erase: () => Promise<unknown>,
): Promise<void> {
  const { deleted, ofJob } = runs.quitting;
  deleted.add(application);
  try {
    // A turn that was starting is at work by its place in the queue, and is stopped there.
    await starting.inTurn(() => {
      cancelWaiting(runs, application, (id) => refresh(runs.options, id));
      return stopTurn(runs, application, "move");
    });
    await Promise.all([runs.beside.stop(application), runs.side.stop(application)]);
    // Each turn reports its own failure. What it saves as it ends must come before the delete.
    await Promise.allSettled([...ofJob].flatMap(([turn, id]) => (id === application ? turn : [])));
    dropForms(runs.options.heldForms(application));
    await erase();
  } catch (error) {
    deleted.delete(application);
    throw error;
  }
  runs.approvals.applicationGone(application);
  forgetTab(runs.readers, application);
  runs.readers.drop(application);
  tabOwners.forgetOwner(application);
  for (const kept of [runs.latestRun, runs.tailoring, runs.asked, runs.control, runs.sent])
    kept.delete(application);
}

export function endings(
  runs: Runs,
  starting: OneAtATime,
  line?: Pick<JobLine, "forget" | "next">,
): Endings {
  const removed = new Map<number, Promise<void>>();
  return {
    quit: () => quitRuns(runs, starting),
    ...tabsGivenUp(runs, starting),
    // The news of the empty tab came before its owners let the page go, so the line looks again.
    ...pageClosing(runs, starting, () => void line?.next().catch(runs.options.takeFailed)),
    pageCrashed: (tabId) => pageCrashed(runs, tabId),
    remove: (application, erase) => {
      const before = removed.get(application);
      if (before !== undefined) return before;
      const erased = removeJob(runs, starting, application, erase).catch((error: unknown) => {
        removed.delete(application);
        throw error;
      });
      // Its tabs are free for the next in the line.
      const removing = erased.then(() => {
        line?.forget(application);
        return line?.next().catch(runs.options.takeFailed);
      });
      removed.set(application, removing);
      return removing;
    },
  };
}
