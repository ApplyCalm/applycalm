// The address an application waits on, as Your turn lists it, and what came of the person's answer.
import { siteHost } from "@applycalm/core/site-host";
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

/**
 * Whether the person said before that the site of `domain` is not the employer's. A no to a job
 * board, a portal or a frame says that they fill it themselves.
 */
const refusedIn = (events: readonly FeedEvent[], domain: string): boolean =>
  events.filter(isAbout).some((event, at, all) => {
    if (event.kind !== "site" || kindOf(event) !== "site") return false;
    const answer = all[at + 1];
    const no = answer?.kind === "siteAnswer" && !answer.confirmed;
    return no && siteHost(event.domain) === siteHost(domain);
  });

function kindOf({ portal, board, framed }: SiteEvent): AskedAddress["kind"] {
  if (portal) return "portal";
  if (board) return "board";
  return framed ? "frame" : "site";
}

/** The address `view`'s last site card asks about, or undefined while none waits. */
export function askedAddress(view: JobView): AskedAddress | undefined {
  const events = eventsOf(view);
  const last = events.findLast(isAbout);
  if (last?.kind !== "site") return undefined;
  const { address, domain, at, ashby, again, takenBack, linked } = last;
  const { company } = view.application;
  const facts = { company: company ?? "", address, linked, refused: refusedIn(events, domain) };
  return {
    kind: kindOf(last),
    domain,
    address,
    at,
    ...(ashby ? { ashby } : {}),
    doubts: addressDoubts({
      ...facts,
      again: again === true || takenBack === true,
      chosen: chosenIn(view),
    }),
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
