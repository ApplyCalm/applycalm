// A new application the agent of one proposes (ARCHITECTURE §3.6). Its card shows the whole job, and
// nothing is made before the person's yes. The yes adds it to their list and starts nothing.
import { addressToOpen } from "@applycalm/browser-engine/address";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { steeredInto } from "@applycalm/core/message-steer";
import { messagesOf } from "@applycalm/core/messages";
import { addProposed, type ProposedJob } from "@applycalm/core/other-applications";
import type { ApprovalAnswer } from "@applycalm/core/run-events";
import type { Proposal, ThreadCalls } from "@applycalm/harness-bridge/tools/threads";
import type { TurnRun } from "./job-browser.ts";
import type { AskHow } from "./job-approvals.ts";
import { refresh, type Runs } from "./job-tools.ts";

/** The new applications one turn may propose, so no page has a card shown again and again. */
export const MOST_PROPOSED = 5;

const no = (message: string): Proposal => ({ status: "no", message });
const NO_NAME = "Give the company and the role in words a reader can see.";
const NOT_LINK =
  "That link is not a web address ApplyCalm can open. Propose the job again with its whole https address, or with no link.";
const NOT_THEIRS =
  "You looked at the person's other applications in this turn, so ApplyCalm takes only a link the person wrote here. Propose the job again with no link, or ask the person to send you the link.";
const ANOTHER_WAITS =
  "Another application you proposed still waits for the person's answer. Go on with your task, and propose this one once they answered.";
const REFUSED =
  "The person said no to this application, so ApplyCalm did not add it. Don't propose it again unless they ask you to.";
const NO_ANSWER =
  "The card ended with no answer, so ApplyCalm added nothing. Don't propose it again. Tell the person they can ask you for it another time.";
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
  /** Shows the card, and tells how it ended. */
  readonly ask: (job: ProposedJob) => Promise<ApprovalAnswer>;
  /** Adds the job the person said yes to. */
  readonly add: (job: ProposedJob) => Promise<number>;
  /** The links the person wrote in the application. */
  readonly links: () => Promise<ReadonlySet<string>>;
  /** How many messages the person sent into the turn. A new one can change their mind. */
  readonly words: () => Promise<number>;
  /** Whether the agent looked at another application in this turn. */
  readonly looked: () => boolean;
  /** How long one call waits for the person. */
  readonly holdMs: number;
}

/** `came`, or that the card still waits after `holdMs` or once the agent's call left. */
async function within(came: Promise<Proposal>, holdMs: number, signal: AbortSignal) {
  const { promise, resolve } = Promise.withResolvers<Proposal>();
  const waits = () => resolve({ status: "waitsForYes" });
  const timer = setTimeout(waits, holdMs);
  signal.addEventListener("abort", waits, { once: true });
  try {
    return await Promise.race([came, promise]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", waits);
  }
}

/** The proposals of one turn, one card at a time. */
export function proposals(proposing: Proposing): ThreadCalls["propose"] {
  const settled = new Map<string, Proposal & { readonly words?: number }>();
  let open: { readonly key: string; readonly came: Promise<Proposal> } | undefined;
  let shown = 0;

  const answer = async (key: string, job: ProposedJob): Promise<Proposal> => {
    try {
      const how = await proposing.ask(job);
      if (how === "allowed") {
        const added = { status: "added" as const, threadId: await proposing.add(job) };
        settled.set(key, added);
        return added;
      }
      const refused = no(how === "refused" ? REFUSED : NO_ANSWER);
      settled.set(key, { ...refused, words: await proposing.words() });
      return refused;
    } finally {
      open = undefined;
    }
  };
  /** Why `job` gets no card, or the job with its link as the tab would open it. */
  const checked = async (job: ProposedJob): Promise<{ job: ProposedJob } | Proposal> => {
    if (job.company === "" || job.role === "") return no(NO_NAME);
    if (job.link === undefined) return { job };
    const link = addressToOpen(job.link)?.href;
    if (link === undefined) return no(NOT_LINK);
    if (proposing.looked() && !(await proposing.links()).has(link)) return no(NOT_THEIRS);
    return { job: { ...job, link } };
  };
  /** What came of the same job before, while it still holds. */
  const before = async (key: string): Promise<Proposal | undefined> => {
    const came = settled.get(key);
    if (came?.words === undefined || came.words === (await proposing.words())) return came;
    settled.delete(key);
    return undefined;
  };
  return async (asked, signal) => {
    const found = await checked(asked);
    if ("status" in found) return found;
    const { job } = found;
    const key = JSON.stringify([job.company, job.role, job.link]);
    const came = await before(key);
    if (came !== undefined) return came;
    if (open !== undefined && open.key !== key) return no(ANOTHER_WAITS);
    if (open === undefined) {
      if (shown === MOST_PROPOSED) return no(NO_MORE);
      shown += 1;
      open = { key, came: answer(key, job) };
    }
    return within(open.came, proposing.holdMs, signal);
  };
}

/** How long the turn's cards wait. */
interface Waits {
  readonly holdMs: number;
  readonly awayMs: number;
}

/** The proposals of the turn `scope`, on cards of its application. */
export function turnProposals(
  { options, approvals }: Pick<Runs, "options" | "approvals">,
  { application, run, ended }: Pick<TurnRun, "application" | "run" | "ended">,
  looked: () => boolean,
  { holdMs, awayMs }: Waits,
): ThreadCalls["propose"] {
  const { workspace } = options;
  const onSite = async () => AT_WORK.includes(await workspace(statusOf(application)));
  const asking: AskHow = approvals.askingHow({ application, run, ended, onSite });
  return proposals({
    ask: async ({ company, role, link }) => {
      const shown = { kind: "application" as const, company, role };
      const ask = link === undefined ? shown : { ...shown, link };
      return (await asking(ask, AbortSignal.timeout(awayMs), () => true)).ended;
    },
    add: async (job) => {
      const added = await workspace(addProposed(job));
      refresh(options, added);
      return added;
    },
    links: async () => linksIn((await workspace(messagesOf(application))).map(({ text }) => text)),
    words: () => workspace(steeredInto(run)),
    looked,
    holdMs,
  });
}
