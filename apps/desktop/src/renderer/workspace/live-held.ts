// The line of each form a page sent with no press of the person's, held for Send it (ARCHITECTURE
// §4.4). Each tab has one line, since a newer form takes the note of the one its tab held. A line
// says sent, not sent or no answer once its form ended, at that time.
import type { FeedEvent, JobView } from "../../shared/job.ts";
import type { FeedItem } from "../preview/model.ts";

/** The line the form `held` shows in the feed of `view`. */
export function heldLine(held: Extract<FeedEvent, { kind: "held" }>, view: JobView): FeedItem {
  const line = { kind: "held", at: new Date(held.at), site: held.site, form: held.form } as const;
  const end = view.runs
    .flatMap((run) => run.events)
    .find((event) => event.kind === "heldEnded" && event.form === held.form);
  if (end?.kind === "heldEnded") {
    const at = new Date(end.at);
    if (end.noAnswer === true) return { ...line, noAnswer: at };
    return end.sent ? { ...line, sent: at } : { ...line, notSent: at };
  }
  // A form neither held now nor ended went when the app closed.
  return view.heldOpen.includes(held.form) ? line : { ...line, notSent: line.at };
}
