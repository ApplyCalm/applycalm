// The address an application waits on, as Your turn lists it, and what came of the person's answer.
import type { FeedEvent, JobView, SiteAnswer } from "../../shared/job.ts";
import { addressDoubts, type AskedAddress } from "./address-doubts.ts";

type SiteEvent = Extract<FeedEvent, { readonly kind: "site" }>;

const isAbout = ({ kind }: FeedEvent) => kind === "site" || kind === "siteAnswer";
const eventsOf = (view: Pick<JobView, "runs">) => view.runs.flatMap((run) => run.events);

/** Whether an agent found the job, also for the application this one is a copy of. */
const isFound = (event: FeedEvent): boolean =>
  (event.kind === "step" && event.step === "foundJob") ||
  (event.kind === "forked" && event.found === true);

/** Whether the person gave the job's link, and no agent found or suggested the job. */
const chosenIn = (view: JobView): boolean =>
  view.application.sourceUrl !== null &&
  view.suggestedAt === undefined &&
  !eventsOf(view).some(isFound);

function kindOf({ portal, board, framed }: SiteEvent): AskedAddress["kind"] {
  if (portal) return "portal";
  if (board) return "board";
  return framed ? "frame" : "site";
}

/** The address `view`'s last site card asks about, or undefined while none waits. */
export function askedAddress(view: JobView): AskedAddress | undefined {
  const last = eventsOf(view).findLast(isAbout);
  if (last?.kind !== "site") return undefined;
  const { address, domain, at, ashby, again, linked } = last;
  const { company } = view.application;
  const facts = { company: company ?? "", address, linked, again: again === true };
  return {
    kind: kindOf(last),
    domain,
    address,
    at,
    ...(ashby ? { ashby } : {}),
    doubts: addressDoubts({ ...facts, chosen: chosenIn(view) }),
  };
}

/**
 * What came of an answer: the application kept it, asks about another address, had an answer from
 * elsewhere already, such as the phone, or kept nothing.
 */
export type SiteOutcome = "yes" | "no" | "changed" | "already" | "none";

/** What `view` kept of the answer to the card of `asked`, read once the answer was sent. */
export function answerIn(
  view: Pick<JobView, "runs">,
  asked: Pick<SiteAnswer, "domain" | "confirmed"> & { readonly at: string },
): SiteOutcome {
  const events = eventsOf(view);
  const card = events.findIndex(
    (event) => event.kind === "site" && event.at === asked.at && event.domain === asked.domain,
  );
  const next = events.slice(card + 1).find(isAbout);
  if (card !== -1 && next === undefined) return "none";
  const { confirmed } = asked;
  if (card !== -1 && next?.kind === "siteAnswer" && next.confirmed === confirmed)
    return confirmed ? "yes" : "no";
  return events.findLast(isAbout)?.kind === "site" ? "changed" : "already";
}
