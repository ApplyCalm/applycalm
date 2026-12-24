// What the agent asks the person before it acts, in a run with their own setup (ARCHITECTURE
// §3.3) or in the mode that asks before each step (step-asks.ts). What it wants to do lives here alone
// while it waits: the workspace keeps that it asked and how that ended (core's approvals.ts).
import { answerApproval, askApproval, yesNotHeard } from "@applycalm/core/approvals";
import type { ApprovalAnswer } from "@applycalm/core/run-events";
import type { AskAnswer, AskPerson, AskQuestion, HarnessAsk } from "@applycalm/harness-bridge/asks";
import type { ApprovalGiven } from "../shared/approval-answer.ts";
import type { WaitingApproval } from "../shared/approvals.ts";
import type { HelperActs } from "./helper-runs.ts";
import type { JobRunOptions } from "./job-run.ts";
import { refresh } from "./job-tools.ts";

const NO: AskAnswer = { allowed: false };

/** The turn that asks: its application, its run, its end and the site it needs. */
export interface AskingTurn {
  readonly application: number;
  readonly run: number;
  readonly ended: AbortSignal;
  /** Whether the person still has the job at work and its site confirmed, as own setup needs. */
  readonly onSite: () => Promise<boolean>;
}

/** The answer the agent gets, and how the request ended in the run. */
export interface AskEnded {
  readonly answer: AskAnswer;
  readonly ended: ApprovalAnswer;
}

/** Shows the person a request as `AskPerson` does, and tells how it ended. */
export type AskHow = (...ask: Parameters<AskPerson>) => Promise<AskEnded>;

const UNANSWERED: AskEnded = { answer: NO, ended: "unanswered" };

/** The person's answer, or none when the request went before they gave one. */
type Given = AskAnswer | undefined;

interface Held extends WaitingApproval {
  readonly turn: AskingTurn;
  readonly settle: (given: Given) => void;
}

export interface Approvals {
  /** Shows the person what the agent of `turn` asks, and answers it as they do. */
  readonly asking: (turn: AskingTurn) => AskPerson;
  /** As `asking`, for a caller that tells a no from a request that went unanswered. */
  readonly askingHow: (turn: AskingTurn) => AskHow;
  /** The requests of `application` that wait on the person now, the first first. */
  readonly waitingApprovals: (application: number) => readonly WaitingApproval[];
  /** The person's answer to one request of one live run. An answer to any other does nothing. */
  readonly answerApproval: (application: number, given: ApprovalGiven) => void;
  /** Refuses what the runs still ask whose site the person took back, or whose job they skipped. */
  readonly siteTakenBack: () => Promise<void>;
  /** Refuses all that waits, as the page that shows it is gone. */
  readonly pageGone: () => void;
}

/** What the person does with what can wait for their yes: helpers, and requests of the agent. */
export type PersonActs = HelperActs & Omit<Approvals, "asking" | "askingHow">;

const wordOf = (given: Given): ApprovalAnswer => {
  if (given === undefined) return "unanswered";
  return given.allowed ? "allowed" : "refused";
};

/** Whether `answer` is one `question` takes: one of its options, or words where it takes words. */
const takes = ({ options, other }: AskQuestion, answer: string | undefined): boolean => {
  if (answer === undefined || answer.trim() === "") return false;
  return other || options.length === 0 || options.some(({ label }) => label === answer);
};

/** The yes `given` holds for `ask`. A yes to questions needs an answer to each. */
function yesTo(ask: HarnessAsk, { answers = [] }: ApprovalGiven): AskAnswer {
  if (ask.kind !== "questions") return { allowed: true };
  const kept = ask.questions.map((question, index) => {
    const answer = answers.length === ask.questions.length ? answers[index] : undefined;
    if (answer === undefined || !takes(question, answer))
      throw new Error("The answers do not fit the agent's questions");
    return [question.id, answer] as const;
  });
  return { allowed: true, answers: Object.fromEntries(kept) };
}

/**
 * Holds `shown` in `held` until the person answers it, or for `over`, whichever comes first. A
 * request whose site was taken back as it was being kept goes at once, before its card opens.
 */
async function answered(held: Set<Held>, shown: Omit<Held, "settle">, over: AbortSignal) {
  const { promise, resolve } = Promise.withResolvers<Given>();
  const settle = (given: Given) => {
    // Gone from here first, so a second press finds no request to answer.
    held.delete(waiting);
    over.removeEventListener("abort", left);
    resolve(given);
  };
  const waiting: Held = { ...shown, settle };
  const left = () => settle(undefined);
  held.add(waiting);
  over.addEventListener("abort", left, { once: true });
  // Read with the request in `held`, so a site taken back from here on finds it there.
  try {
    if (over.aborted || !(await shown.turn.onSite())) left();
  } catch (error) {
    left();
    throw error;
  }
  return { promise };
}

/** How a request ended, whose yes counts only while `stands`. `close` ends it when that fails. */
async function endingOf(
  given: Given,
  stands: Parameters<AskPerson>[2],
  close: () => Promise<void>,
): Promise<ApprovalAnswer> {
  const word = wordOf(given);
  if (word !== "allowed") return word;
  try {
    return (await stands()) ? word : "overtaken";
  } catch (error) {
    // No card is left to answer it, so it would stay open until the turn ends.
    await close();
    throw error;
  }
}

const requestOf = (held: Set<Held>, application: number, given: ApprovalGiven) =>
  [...held].find(
    ({ turn, run, number }) =>
      turn.application === application && run === given.run && number === given.number,
  );

export function approvals(options: JobRunOptions): Approvals {
  const { workspace } = options;
  const held = new Set<Held>();
  const ask = async (
    turn: AskingTurn,
    wanted: HarnessAsk,
    over: AbortSignal,
    stands: Parameters<AskPerson>[2],
  ): Promise<AskEnded> => {
    const { application, run, ended, onSite } = turn;
    if (over.aborted || !(await onSite())) return UNANSWERED;
    const server = wanted.kind === "server" ? { server: wanted.server } : {};
    const number = await workspace(askApproval(run, { asks: wanted.kind, ...server }));
    const { promise } = await answered(held, { turn, run, number, ask: wanted }, over);
    refresh(options, application);
    const given = await promise;
    // The turn's own end keeps it as unanswered, with why the turn ended (core's endTurn).
    if (ended.aborted) return UNANSWERED;
    // The person can take the site back between the page's last look and their press.
    const onIt = given?.allowed === true ? await onSite() : true;
    const kept = onIt && !over.aborted ? given : undefined;
    const keep = (how: ApprovalAnswer) => workspace(answerApproval(run, number, how));
    const how = await endingOf(kept, stands, () => keep("unanswered"));
    await keep(how);
    const answer = how === "overtaken" || kept === undefined ? NO : kept;
    if (!over.aborted) return { answer, ended: how };
    // The agent went while the yes was being kept, so it never heard it.
    if (how === "allowed") await workspace(yesNotHeard(run, number));
    return UNANSWERED;
  };
  const askingHow: Approvals["askingHow"] = (turn) => async (wanted, gone, stands) => {
    try {
      return await ask(turn, wanted, AbortSignal.any([turn.ended, gone]), stands);
    } catch (error) {
      // A turn that ended as this was kept has nothing to say of it.
      if (!turn.ended.aborted) options.takeFailed(error);
      return UNANSWERED;
    } finally {
      refresh(options, turn.application);
    }
  };
  return {
    askingHow,
    asking: (turn) => {
      const how = askingHow(turn);
      return async (...asked) => (await how(...asked)).answer;
    },
    waitingApprovals: (application) =>
      [...held]
        .filter(({ turn }) => turn.application === application)
        .map(({ run, number, ask: wanted }) => ({ run, number, ask: wanted })),
    answerApproval: (application, given) => {
      const found = requestOf(held, application, given);
      if (found === undefined) return;
      found.settle(given.allowed ? yesTo(found.ask, given) : NO);
    },
    siteTakenBack: async () => {
      for (const each of held) if (!(await each.turn.onSite())) each.settle(undefined);
    },
    pageGone: () => {
      for (const each of held) each.settle(undefined);
    },
  };
}
