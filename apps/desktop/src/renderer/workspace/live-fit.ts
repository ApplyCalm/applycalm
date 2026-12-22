// The fit card in the live Workspace (PRD, Journey B step 4): the CV the agent proposed, the job's
// fit, the person's CVs and the language the application goes out in.
import { isLanguageCode } from "@applycalm/core/languages";
import type { FeedEvent, JobView } from "../../shared/job.ts";
import type { FeedItem, Local } from "../preview/model.ts";

// The agent's words are in the person's language, so both languages show them as written.
const asWritten = (text: string): Local => ({ en: text, ar: text });

/** The language the card opens with: the application's, or its CV's for a job from an earlier build. */
function languageOn(view: JobView, cv: string): string {
  const written = view.language ?? view.cvs.find(({ id }) => id === cv)?.language;
  return written !== undefined && isLanguageCode(written) ? written : "en";
}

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
    cvs: view.cvs.map(({ id, name, language, title }) => ({ id, name, language, headline: title })),
    language: languageOn(view, String(event.cv)),
    reasons: event.reasons.map(asWritten),
    strengths: (view.fit?.strengths ?? []).map(asWritten),
    gaps: (view.fit?.gaps ?? []).map(asWritten),
    chosen: false,
    ...(closed ? { closed: true as const } : {}),
  };
}
