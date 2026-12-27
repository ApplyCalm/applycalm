// The line of each form a page sent with no press of the person's, held for Send it (ARCHITECTURE
// §4.4). Each tab has one line, since a newer form takes the note of the one its tab held. A line
// says sent, not sent or no answer once its form ended, at that time.
import type { FeedEvent, JobView } from "../../shared/job.ts";
import type { FeedItem } from "../preview/model.ts";
import { otherSent } from "./live-forks.ts";

/** The line the form `held` shows in the feed of `view`. */
export function heldLine(held: Extract<FeedEvent, { kind: "held" }>, view: JobView): FeedItem {
  const events = view.runs.flatMap((run) => run.events);
  const letGo = events.find((event) => event.kind === "heldLetGo" && event.form === held.form);
  const over = letGo?.kind === "heldLetGo" && letGo.notApplication === true;
  const own = { kind: "held", at: new Date(held.at), site: held.site, form: held.form } as const;
  const line = over ? { ...own, notApplication: over } : own;
  const end = events.find((event) => event.kind === "heldEnded" && event.form === held.form);
  if (end?.kind === "heldEnded") {
    const at = new Date(end.at);
    if (end.noAnswer === true) return { ...line, noAnswer: at };
    return end.sent ? { ...line, sent: at } : { ...line, notSent: at };
  }
  const open = view.heldOpen.includes(held.form);
  // One waiting that no tab holds now is gone, and its end is not noted yet (Next 344).
  if (view.heldWaiting.includes(held.form))
    return open ? { ...line, waits: true } : { ...line, ending: true };
  if (open) return { ...line, ...otherSent(view) };
  // A form neither held now nor ended went when the app closed: one Send it let go may have
  // reached its site, which gave no answer before then.
  return letGo === undefined
    ? { ...line, notSent: line.at }
    : { ...line, noAnswer: new Date(letGo.at) };
}
