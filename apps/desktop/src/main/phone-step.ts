// Which of the four steps a phone shows an application at. It is read from the whole feed, of which
// a phone gets only the last things.
import type { Attention } from "@applycalm/core/attention";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { FeedEvent, JobView } from "../shared/job.ts";

/** What the rest of a phone's view already says of the application. */
export interface Known extends Pick<PhoneJob, "waits" | "cvSaved"> {
  readonly route: JobView["application"]["route"];
  readonly made: Attention["made"];
}

/** The last site the agent asked about and its answer. A frame of the form is part of the form. */
function lastSite(events: readonly FeedEvent[]): { readonly confirmed?: boolean } | undefined {
  const at = events.findLastIndex((event) => event.kind === "site" && event.framed !== true);
  if (at < 0) return undefined;
  const answer = events.slice(at).find((event) => event.kind === "siteAnswer");
  return answer?.kind === "siteAnswer" ? { confirmed: answer.confirmed } : {};
}

/**
 * The step in hand, or undefined where the application takes other steps: by email, or by hand
 * after a no to the site.
 */
export function phoneStep(
  events: readonly FeedEvent[],
  { route, waits, made, cvSaved }: Known,
): PhoneJob["step"] {
  if (route === "email" || made !== undefined) return undefined;
  const site = lastSite(events);
  if (site === undefined) return events.some(({ kind }) => kind === "fit") ? undefined : "site";
  if (site.confirmed === undefined) return "site";
  if (!site.confirmed) return undefined;
  if (!cvSaved) return "cv";
  return waits === "ready" ? "submit" : "form";
}
