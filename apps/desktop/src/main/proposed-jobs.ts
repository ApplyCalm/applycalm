// A new application the agent of one proposes (ARCHITECTURE §3.6). Its card shows the whole job, and
// nothing is made before the person's yes. The yes adds it to their list and starts nothing.
import { addressToOpen } from "@applycalm/browser-engine/address";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { type NoYes, noBefore } from "@applycalm/core/approval-no";
import { personsWordsInto } from "@applycalm/core/message-steer";
import { messagesOf } from "@applycalm/core/messages";
import type { ProposedJob } from "@applycalm/core/other-applications";
import type { Proposal, ThreadCalls } from "@applycalm/harness-bridge/tools/threads";
import type { TurnRun } from "./job-browser.ts";
import type { AddEnded } from "./job-approvals.ts";
import { refresh, type Runs } from "./job-tools.ts";
import { type Gate, oneCard } from "./one-card.ts";

/** The new applications one turn may propose, so no page has a card shown again and again. */
export const MOST_PROPOSED = 5;

const no = (message: string): Proposal => ({ status: "no", message });
const NO_NAME = "Give the company and the role in words a reader can see.";
const NOT_LINK =
  "That link is not a web address ApplyCalm can open. Propose the job again with its whole https address, or with no link.";
const NOT_THEIRS =
  "You looked at the person's other applications in this turn, so ApplyCalm takes only a link the person wrote here. Propose the job again with no link, or ask the person to send you the link.";
const ANOTHER_WAITS =
  "Another card of yours still waits for the person's answer. Go on with your task, and propose this application once they answered.";
const REFUSED =
  "The person said no to this application, so ApplyCalm did not add it. Don't propose it again unless they ask you to.";
const NO_ANSWER =
  "The card ended with no answer, so ApplyCalm added nothing. Don't propose it again. Tell the person they can ask you for it another time.";
const NOT_ADDED =
  "The person said yes, but ApplyCalm could not add this application. Don't propose it again. Tell the person they can add it themselves.";
const NO_MORE = `You proposed ${MOST_PROPOSED} applications in this turn, which is the most. Go on with your task.`;

/** Every web address the person wrote in the messages of an application, as the tab would open it. */
export const linksIn = (texts: readonly string[]): ReadonlySet<string> =>
  new Set(
    texts
      .flatMap((text) => text.split(/[\s<>"([{«“]+/u))
      .flatMap((word) => [word, word.replace(/[)\]}».,;:!?”،؛؟。]+$/u, "")])
      .flatMap((word) => addressToOpen(word)?.href ?? []),
  );

export interface Proposing {
  /** Shows the card, adds the job on the person's yes, and tells how it ended. */
  readonly ask: (job: ProposedJob) => Promise<AddEnded>;
  /** The links the person wrote in the application. */
  readonly links: () => Promise<ReadonlySet<string>>;
  /** How many messages the person sent into the turn. A new one can change their mind. */
  readonly words: () => Promise<number>;
  /** How the person's no to the job in an earlier turn came about, while it holds. */
  readonly noBefore: (job: ProposedJob) => Promise<NoYes | undefined>;
  /** Whether the agent looked at another application in this turn. */
  readonly looked: () => boolean;
  /** How long one call waits for the person. */
  readonly holdMs: number;
  readonly gate: Gate;
}

const WORDS = { refused: REFUSED, unanswered: NO_ANSWER, overtaken: NOT_ADDED };

/**
 * Whether `one` and `other` are the same job, as the agent can send it again with its link or
 * without. Two links are two jobs.
 */
const same = (one: ProposedJob, other: ProposedJob): boolean =>
  one.company === other.company &&
  one.role === other.role &&
  (one.link === other.link || one.link === undefined || other.link === undefined);

/** `job` with its link as the tab would open it, or why it can get no card. */
export function linked(job: ProposedJob): ProposedJob | string {
  if (job.company === "" || job.role === "") return NO_NAME;
  if (job.link === undefined) return job;
  const link = addressToOpen(job.link)?.href;
  return link === undefined ? NOT_LINK : { ...job, link };
}

/** The proposals of one turn, one card at a time. */
export function proposals(proposing: Proposing): ThreadCalls["propose"] {
  const theirs = async ({ link }: ProposedJob) =>
    link === undefined || !proposing.looked() || (await proposing.links()).has(link);
  const propose = oneCard<ProposedJob, Proposal>({
    ask: async (job) => {
      const how = await proposing.ask(job);
      return "added" in how
        ? { came: { status: "added", threadId: how.added }, yes: true }
        : { came: no(WORDS[how.ended]), yes: false };
    },
    refuses: async (job) => {
      const before = await proposing.noBefore(job);
      if (before !== undefined) return no(WORDS[before]);
      return (await theirs(job)) ? undefined : no(NOT_THEIRS);
    },
    same,
    closes: same,
    words: proposing.words,
    most: MOST_PROPOSED,
    says: { waits: { status: "waitsForYes" }, another: no(ANOTHER_WAITS), noMore: no(NO_MORE) },
    holdMs: proposing.holdMs,
    gate: proposing.gate,
  });
  return async (asked, signal) => {
    const job = linked(asked);
    return typeof job === "string" ? no(job) : propose(job, signal);
  };
}

/** How long the turn's cards wait, and whether one is open. */
export interface Waits {
  readonly holdMs: number;
  readonly awayMs: number;
  readonly gate: Gate;
}

/** The proposals of the turn `scope`, on cards of its application. */
export function turnProposals(
  { options, approvals }: Pick<Runs, "options" | "approvals">,
  { application, run, ended }: Pick<TurnRun, "application" | "run" | "ended">,
  looked: () => boolean,
  { holdMs, awayMs, gate }: Waits,
): ThreadCalls["propose"] {
  const { workspace } = options;
  const onSite = async () => AT_WORK.includes(await workspace(statusOf(application)));
  const asking = approvals.askingToAdd({ application, run, ended, onSite });
  return proposals({
    ask: async ({ company, role, link }) => {
      const shown = { kind: "application" as const, company, role };
      const ask = link === undefined ? shown : { ...shown, link };
      const how = await asking(ask, AbortSignal.timeout(awayMs));
      if ("added" in how) refresh(options, how.added);
      return how;
    },
    links: async () => {
      const sent = await workspace(messagesOf(application));
      // A message the agent of another application wrote holds no link of the person's.
      return linksIn(sent.flatMap(({ text, by }) => (by === undefined ? [text] : [])));
    },
    words: () => workspace(personsWordsInto(run)),
    // A run keeps the names alone, so an earlier no covers each link to a job with those names.
    noBefore: ({ company, role }) =>
      workspace(noBefore(run, ({ job }) => job?.company === company && job.role === role)),
    looked,
    holdMs,
    gate,
  });
}
