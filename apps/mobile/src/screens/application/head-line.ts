// What stands under an application's name: what waits, where no card right below says it.
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { offeredIn } from "../../jobs/cv-review.ts";
import type { Need } from "../need-lines.ts";
import { waitsNow } from "./waits.ts";

/** What the first card under the name says itself. */
const IN_CARD: readonly Need["kind"][] = ["site", "fit", "ready", "form", "failed"];

/** What waits, or `questions` or `changes` where a second one lies below the first and the line
 * counts them. */
export function headLine(job: PhoneJob): Need["kind"] | "questions" | "changes" | undefined {
  const waits = waitsNow(job);
  if (waits === null || IN_CARD.includes(waits)) return undefined;
  // A question of the agent's own setup has no card here, whichever others show.
  if (waits === "question" && job.onComputer !== true)
    return job.questions.length > 1 ? "questions" : undefined;
  const changes = job.cvChanges === null ? 0 : offeredIn(job.cvChanges).length;
  return waits === "cvChanges" && changes > 1 ? "changes" : waits;
}
