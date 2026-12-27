// The fit card in the live Workspace (PRD, Journey B step 4): the CV the agent proposed, the job's
// fit, the person's CVs and the language the application goes out in.
import type { FeedEvent, JobView } from "../../shared/job.ts";
import type { FeedItem, Local } from "../preview/model.ts";

/** How the person settled a fit card. */
export type FitAnswer =
  | {
      readonly cv: string;
      readonly chosen: true;
      readonly two?: true;
      readonly ahead?: "adjust" | "asIs";
    }
  | { readonly skipped: true }
  | { readonly reopened: true };

// The agent's words are in the person's language, so both languages show them as written.
const asWritten = (text: string): Local => ({ en: text, ar: text });

/** The CV they chose, on the card or before it in Find jobs. */
export const cvChosen = (event: Extract<FeedEvent, { kind: "cvChoice" }>): FitAnswer => ({
  cv: String(event.cv),
  chosen: true,
  ...(event.two === undefined ? {} : { two: true as const }),
  ...(event.ahead === undefined ? {} : { ahead: event.ahead }),
});

/**
 * The fit card of the CV the agent proposed, with the job's fit and every CV of the person's. It
 * waits no more once the posting closed before they applied.
 */
export function fitCard(
  event: Extract<FeedEvent, { kind: "fit" }>,
  view: JobView,
  closed: boolean,
): FeedItem {
  return {
    kind: "fit",
    at: new Date(event.at),
    cv: String(event.cv),
    cvs: view.cvs.map(({ title, ...cv }) => ({ ...cv, headline: title })),
    language: view.language ?? "en",
    reasons: event.reasons.map(asWritten),
    strengths: (view.fit?.strengths ?? []).map(asWritten),
    gaps: (view.fit?.gaps ?? []).map(asWritten),
    chosen: false,
    ...(event.again === undefined ? {} : { again: event.again }),
    ...(closed ? { closed: true as const } : {}),
  };
}
