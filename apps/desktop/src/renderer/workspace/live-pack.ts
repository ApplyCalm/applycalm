// The files an application by hand or by email ends in, and whether they still hold its CV.
import type { FeedEvent, JobView } from "../../shared/job.ts";
import type { FeedItem } from "../preview/model.ts";

export const onCard = (event: FeedEvent) => ["fit", "cvChoice", "skip"].includes(event.kind);

/** The card of a pack or a drafted email, with its mark once the application was given another CV. */
export function madeWithCv(
  event: Extract<FeedEvent, { kind: "pack" | "emailDraft" }>,
  view: JobView,
): FeedItem {
  const events = view.runs.flatMap((run) => run.events);
  const earlier =
    events.indexOf(event) < events.findLastIndex(onCard) ? { earlier: true as const } : {};
  const at = new Date(event.at);
  if (event.kind === "pack") {
    const { file, answers, note } = event;
    return { kind: "pack", at, file, answers, note, ...earlier };
  }
  const { to, subject, body, file } = event;
  return { kind: "emailDraft", at, to, subject, body, file, ...earlier };
}
