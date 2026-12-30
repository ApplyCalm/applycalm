// The card of each request the agent made before it acted (ARCHITECTURE §3.3). The run keeps that
// it asked and how that ended. What it asked for comes with the page, only while it waits.
import type { FeedEvent, JobView } from "../../shared/job.ts";
import type { FeedItem } from "../preview/model.ts";

type Asked = Extract<FeedEvent, { readonly kind: "approval" }>;
type Answered = Extract<FeedEvent, { readonly kind: "approvalAnswer" }>;

/** The card of request `asked` of run `run`, with what it asks for while it waits. */
export function approvalCard(asked: Asked, run: number, { approvals = [] }: JobView): FeedItem {
  const { number, asks, server, job, named } = asked;
  const waiting = approvals.find((one) => one.run === run && one.number === number);
  return {
    kind: "approval",
    at: new Date(asked.at),
    number,
    asks,
    ...(server === undefined ? {} : { server }),
    ...(job === undefined ? {} : { job }),
    ...(named === undefined ? {} : { to: named }),
    ...(waiting === undefined ? {} : { waiting }),
  };
}

/**
 * The answer folds the card of the request it names, in the run read last, into one line. A step in
 * the page the person allowed leaves none, as the run's own rows say what was done.
 */
export function answeredApproval(items: readonly FeedItem[], { number, answer, named }: Answered) {
  const at = items.findLastIndex((item) => item.kind === "approval" && item.number === number);
  return items.flatMap((item, index): FeedItem[] => {
    if (index !== at || item.kind !== "approval") return [item];
    if (item.asks === "steps" && answer === "allowed") return [];
    const { waiting: _, ...line } = item;
    return [{ ...line, answer, ...(named === undefined ? {} : { added: named }) }];
  });
}
