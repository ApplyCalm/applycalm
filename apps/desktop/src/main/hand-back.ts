// Hand back gives the agent the tab before the workspace has a run for it (ARCHITECTURE §4.3).
import { currentWhile } from "./fill-control.ts";
import { goOn, type NextTurns } from "./job-next.ts";
import type { Current, JobRuns } from "./job-run.ts";
import { cancelWaiting, type Driven, type Runs, stopDriving, watchFill } from "./job-tools.ts";

/** Watches the tab for input from Hand back until the turn it starts takes over or falls through. */
export async function watchHandBack(
  runs: Runs,
  application: number,
  ready: Parameters<JobRuns["handBack"]>[1],
  unlessAtWork: (current: Current, driven: Driven) => NextTurns,
) {
  if (runs.driven.get(application)?.stopped) cancelWaiting(runs, application);
  if (
    runs.working.has(application) ||
    runs.driven.has(application) ||
    [...runs.driven.values()].some((other) => !other.owner.isPersons())
  )
    return;
  const driven = watchFill(runs, application);
  const release = () => {
    if (runs.driven.get(application) !== driven) return;
    stopDriving(runs, application, driven);
    runs.options.changed(application);
  };
  let queuedFill = false;
  try {
    const request = await ready();
    if (!request || driven.stopped) return;
    const current = currentWhile(request.current, () => runs.driven.get(application) === driven);
    if (!current()) return;
    queuedFill = true;
    void goOn(unlessAtWork(current, driven), application, request.link, true).finally(release);
  } finally {
    if (!queuedFill) release();
  }
}
