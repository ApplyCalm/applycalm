// What ends an application's turns for good: the app's quit, and the person's delete.
import { dropForms } from "@applycalm/browser-engine/held";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { forgetTab, quitRuns, stopTurn } from "./job-cleanup.ts";
import { cancelWaiting, refresh, type Runs } from "./job-tools.ts";
import type { OneAtATime } from "./one-at-a-time.ts";

export interface Endings {
  /** Ends every turn, waits until each one's end is kept, Codex gone, and starts none after. */
  readonly quit: () => Promise<void>;
  /**
   * The person's delete of `application`: its turn ends, no turn of it starts any more, and `erase`
   * runs once every end is kept. An `erase` that fails leaves the application free to go on. A
   * second delete of the same application ends as the first one does.
   */
  readonly remove: (application: number, erase: () => Promise<void>) => Promise<void>;
}

async function removeJob(
  runs: Runs,
  starting: OneAtATime,
  application: number,
  erase: () => Promise<void>,
): Promise<void> {
  const { deleted, ofJob } = runs.quitting;
  deleted.add(application);
  try {
    // A turn that was starting is at work by its place in the queue, and is stopped there.
    await starting.inTurn(() => {
      cancelWaiting(runs, application, (id) => refresh(runs.options, id));
      return stopTurn(runs, application, "move");
    });
    // Each turn reports its own failure. What it saves as it ends must come before the delete.
    await Promise.allSettled([...ofJob].flatMap(([turn, id]) => (id === application ? turn : [])));
    dropForms(runs.options.heldForms(application));
    await erase();
  } catch (error) {
    deleted.delete(application);
    throw error;
  }
  forgetTab(runs.readers, application);
  tabOwners.forgetOwner(application);
  for (const kept of [runs.latestRun, runs.tailoring, runs.asked, runs.control, runs.sent])
    kept.delete(application);
}

export function endings(runs: Runs, starting: OneAtATime): Endings {
  const removed = new Map<number, Promise<void>>();
  return {
    quit: () => quitRuns(runs, starting),
    remove: (application, erase) => {
      const before = removed.get(application);
      if (before !== undefined) return before;
      const removing = removeJob(runs, starting, application, erase).catch((error: unknown) => {
        removed.delete(application);
        throw error;
      });
      removed.set(application, removing);
      return removing;
    },
  };
}
