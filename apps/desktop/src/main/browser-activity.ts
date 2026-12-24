// Who has the first tab, and whether the agent waits there for the person's yes, as the browser's
// bar shows it (DESIGN.md).
import type { BrowserActivity } from "../shared/job.ts";
import type { Runs } from "./job-tools.ts";

/** The first tab stays open when the person switches applications. Only one turn runs at a time. */
export type Activity = Pick<Runs, "working" | "driven" | "stoppedBy">;

/** `waits` tells whether a card of the application waits for the person. */
export function browserActivityOf(
  runs: Activity,
  waits: (application: number) => boolean = () => false,
): BrowserActivity {
  for (const [id, turn] of runs.working) {
    if (!runs.driven.has(id) && !runs.stoppedBy.has(turn) && turn.pollUnsafe() === undefined)
      return waits(id) ? "waiting" : "reading";
  }
  // Hand back can arrive while a different job still has to finish stopping.
  for (const [application, { owner, turnId }] of runs.driven) {
    if (owner.isPersons()) continue;
    const fill = { application: String(application), turnId };
    return waits(application) ? { ...fill, waits: true } : fill;
  }
  return runs.working.size === 0 && runs.driven.size === 0 ? "idle" : "person";
}
