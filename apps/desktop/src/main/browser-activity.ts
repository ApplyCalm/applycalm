// Who has a first tab, and whether the agent waits there for the person's yes, as the browser's bar
// shows it (DESIGN.md).
import type { BrowserActivity } from "../shared/job.ts";
import type { Runs } from "./job-tools.ts";

export type Activity = Pick<Runs, "working" | "driven" | "stoppedBy">;

/**
 * Who drives the tabs that the turns of the applications of `there` work in, or the one tab all
 * share. `waits` tells whether a card of the application waits for the person.
 */
export function browserActivityOf(
  runs: Activity,
  waits: (application: number) => boolean = () => false,
  there: (application: number) => boolean = () => true,
): BrowserActivity {
  for (const [id, turn] of runs.working) {
    if (!there(id)) continue;
    if (!runs.driven.has(id) && !runs.stoppedBy.has(turn) && turn.pollUnsafe() === undefined)
      return waits(id) ? "waiting" : "reading";
  }
  // Hand back can arrive while a different job still has to finish stopping.
  for (const [application, { owner, turnId }] of runs.driven) {
    if (!there(application) || owner.isPersons()) continue;
    const fill = { application: String(application), turnId };
    return waits(application) ? { ...fill, waits: true } : fill;
  }
  return runs.working.size === 0 && runs.driven.size === 0 ? "idle" : "person";
}
