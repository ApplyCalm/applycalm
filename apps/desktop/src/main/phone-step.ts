// Which of the four steps a phone shows an application at. It is read from the whole feed, of which
// a phone gets only the last things.
import { fillsForm } from "@applycalm/core/applications";
import type { Attention } from "@applycalm/core/attention";
import { byHand } from "@applycalm/core/page-waits";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { FeedEvent } from "../shared/job.ts";

/** What the rest of a phone's view already says of the application. */
export interface Known extends Pick<PhoneJob, "waits" | "cvSaved"> {
  /** The route core keeps, as the page's list names a board's form and applying by hand alike. */
  readonly route: string | null;
  readonly made: Attention["made"];
  /** Whether the person took back their yes to the site since, as in Settings. */
  readonly siteTaken: boolean;
}

/** Whether the person said yes to the last site asked about. A frame is part of its form. */
function siteConfirmed(events: readonly FeedEvent[]): boolean {
  const at = events.findLastIndex((event) => event.kind === "site" && event.framed !== true);
  if (at < 0) return false;
  const answer = events.slice(at).find((event) => event.kind === "siteAnswer");
  return answer?.kind === "siteAnswer" && answer.confirmed;
}

/**
 * The step in hand, or undefined where the agent fills no form: by email, or by hand on a job
 * board or a government portal. A no to the employer's site leaves the site to find again.
 */
export function phoneStep(
  events: readonly FeedEvent[],
  { route, waits, made, cvSaved, siteTaken }: Known,
): PhoneJob["step"] {
  if (made !== undefined || (route !== null && !fillsForm(route))) return undefined;
  if (byHand([{ events }])) return undefined;
  // A form that is ready is theirs to send, as its card still says.
  if ((siteTaken && waits !== "ready") || !siteConfirmed(events)) return "site";
  if (!cvSaved) return "cv";
  return waits === "ready" ? "submit" : "form";
}
