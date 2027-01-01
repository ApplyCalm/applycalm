// What the agent asks the person before it acts, in a run with their own setup (ARCHITECTURE
// §3.3) or in the mode that asks before each step (step-asks.ts). What it wants to do lives here alone
// while it waits: the workspace keeps that it asked and how that ended (core's approvals.ts).
import { once } from "node:events";
import {
  answerAdding,
  answerApproval,
  answerWith,
  type ApprovalAsk,
  askApproval,
  yesNotHeard,
} from "@applycalm/core/approvals";
import { NotForOriginal } from "@applycalm/core/agent-copies";
import { NotAtWork, type sendOn } from "@applycalm/core/agent-messages";
import { NotForkable } from "@applycalm/core/forks";
import { addProposed } from "@applycalm/core/other-applications";
import type { AgentUsed, ApprovalAnswer } from "@applycalm/core/run-events";
import type { AskAnswer, AskPerson, AskQuestion, HarnessAsk } from "@applycalm/harness-bridge/asks";
import type { ApprovalGiven } from "../shared/approval-answer.ts";
import type { WaitingApproval } from "../shared/approvals.ts";
import type { HelperActs } from "./helper-runs.ts";
import type { JobRunOptions } from "./job-run.ts";
import { refresh } from "./job-tools.ts";
import { passes } from "./passes-on.ts";
import type { SideChats } from "./side-chats.ts";

const NO: AskAnswer = { allowed: false };

/** How long the end of a turn waits for what the person answered just before it. */
export const ANSWERS_MS = 2_000;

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
  /** The person said yes as the turn ended, so its agent never heard it. */
  readonly unheard?: true;
}

/** Shows the person a request as `AskPerson` does, and tells how it ended. */
export type AskHow = (...ask: Parameters<AskPerson>) => Promise<AskEnded>;

const UNANSWERED: AskEnded = { answer: NO, ended: "unanswered" };
const UNHEARD: AskEnded = { ...UNANSWERED, unheard: true };

type NewApplication = Extract<HarnessAsk, { readonly kind: "application" }>;

/** How a suggested application ended: added under its id, or not. */
export type AddEnded =
  | { readonly added: number }
  | { readonly ended: Exclude<ApprovalAnswer, "allowed"> };

/** Shows the person the application an agent suggests, until `gone`, and adds it on their yes. */
export type AskToAdd = (ask: NewApplication, gone: AbortSignal) => Promise<AddEnded>;

type Message = Extract<HarnessAsk, { readonly kind: "message" }>;

/** How a message for another application ended: sent, or not. */
export type SendEnded = "sent" | Exclude<ApprovalAnswer, "allowed">;

/** Shows the person a message for another application, until `gone`, and runs `send` on their yes. */
export type AskToSend = (
  ask: Message,
  gone: AbortSignal,
  send: ReturnType<typeof sendOn>,
) => Promise<SendEnded>;

/** How a request whose yes makes something ended: with what was made, or without. */
export type Made<A> = { readonly made: A } | { readonly ended: Exclude<ApprovalAnswer, "allowed"> };

/**
 * Shows the person a request until `gone`. On their yes `make` makes something, and keeps that yes
 * together with it under the request's number.
 */
export type AskToMake = <A>(
  ask: HarnessAsk,
  gone: AbortSignal,
  make: (number: number) => Promise<A>,
) => Promise<Made<A>>;

/** The person's answer, or none when the request went before they gave one. */
type Given = AskAnswer | undefined;

interface Held extends WaitingApproval {
  readonly turn: AskingTurn;
  /** A yes makes something in ApplyCalm, and starts no step of the agent. */
  readonly makes?: true;
  readonly settle: (given: Given) => void;
  /** Whether the run keeps the person's answer as they gave it, once that is known. */
  readonly counts: Promise<boolean>;
}

export interface Approvals {
  /** Shows the person what the agent of `turn` asks, and answers it as they do. */
  readonly asking: (turn: AskingTurn) => AskPerson;
  /** As `asking`, for a caller that tells a no from a request that went unanswered. */
  readonly askingHow: (turn: AskingTurn) => AskHow;
  /** Asks about the application the agent of `turn` suggests. */
  readonly askingToAdd: (turn: AskingTurn) => AskToAdd;
  /** Asks about a message the agent of `turn` wrote for the agent of another application. */
  readonly askingToSend: (turn: AskingTurn) => AskToSend;
  /** Asks about anything else the agent of `turn` suggests, such as a copy. */
  readonly askingToMake: (turn: AskingTurn) => AskToMake;
  /** The requests of `application` that wait on the person now, the first first. */
  readonly waitingApprovals: (application: number) => readonly WaitingApproval[];
  /**
   * The person's answer to one request of one live run, and whether it is kept as they gave it. One
   * to any other request does nothing, and a yes can come too late for what it allows.
   */
  readonly answerApproval: (application: number, given: ApprovalGiven) => Promise<boolean>;
  /** Ends once what the person answered in run `run` is kept, and `ANSWERS_MS` after its turn's end. */
  readonly answersKept: (run: number) => Promise<void>;
  /** Refuses what the runs still ask whose site the person took back, or whose job they skipped. */
  readonly siteTakenBack: () => Promise<void>;
  /** Takes back each request that names `application`, which the person deleted. */
  readonly applicationGone: (application: number) => void;
  /** Refuses all that waits, as the page that shows it is gone. */
  readonly pageGone: () => void;
}

/** What the person does beside the turns: helpers, requests of the agent and the side chats. */
export type PersonActs = HelperActs &
  Pick<Approvals, "waitingApprovals" | "answerApproval" | "siteTakenBack" | "pageGone"> & {
    readonly sideChats: SideChats;
    /** Ends each turn by a yes for an account that `ofAccount` picks, while its agent has no task. */
    readonly accountChanged: (ofAccount: (used: AgentUsed) => boolean) => void;
  };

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

/**
 * What the run keeps of `ask`: its kind, a server's name, the names of a suggested job and the
 * application a message or a CV is for.
 */
function keptOf(ask: HarnessAsk): ApprovalAsk {
  if (ask.kind === "server") return { asks: ask.kind, server: ask.server };
  if (ask.kind === "message" || ask.kind === "cvBack") return { asks: ask.kind, to: ask.to };
  if (ask.kind !== "application") return { asks: ask.kind };
  return { asks: ask.kind, job: { company: ask.company, role: ask.role } };
}

const requestOf = (held: Set<Held>, application: number, given: ApprovalGiven) =>
  [...held].find(
    ({ turn, run, number }) =>
      turn.application === application && run === given.run && number === given.number,
  );

/** A request that is over: its number in its run, and the answer that still counts. */
interface Heard {
  readonly number: number;
  readonly given: Given;
}

interface Asking {
  readonly turn: AskingTurn;
  readonly ask: HarnessAsk;
  readonly makes?: true;
  readonly over: AbortSignal;
  /** Says whether the person's answer counted. */
  readonly counted: PromiseWithResolvers<boolean>;
}

type Hears = (asking: Asking) => Promise<Heard | "unheard" | undefined>;

/**
 * Keeps each request in its run and shows it. None comes back once its turn is over, but for a no and
 * a yes that makes something, which are the person's own from their press on.
 */
function hearing(options: JobRunOptions, held: Set<Held>): Hears {
  const { workspace } = options;
  return async ({ turn, ask, makes, over, counted }) => {
    const { application, run, ended, onSite } = turn;
    if (over.aborted || !(await onSite())) return undefined;
    const number = await workspace(askApproval(run, keptOf(ask)));
    const { promise } = await answered(
      held,
      { turn, run, number, ask, ...(makes && { makes }), counts: counted.promise },
      over,
    );
    refresh(options, application);
    const given = await promise;
    const stays = given !== undefined && (makes === true || !given.allowed);
    // The person can take the site back between the page's last look and their press.
    const onIt = given?.allowed === true ? await onSite() : true;
    // The turn's own end keeps it as unanswered, with why the turn ended (core's endTurn).
    if (ended.aborted && !stays) return given && "unheard";
    return { number, given: onIt && (stays || !over.aborted) ? given : undefined };
  };
}

/** Runs `ask` for `turn`, or answers `none` when it failed, which the person is told. */
async function told<A>(
  options: JobRunOptions,
  turn: AskingTurn,
  none: A,
  ask: (counted: Asking["counted"]) => Promise<A>,
) {
  const counted = Promise.withResolvers<boolean>();
  try {
    return await ask(counted);
  } catch (error) {
    // A turn that ended as this was kept has nothing to say of it.
    if (!turn.ended.aborted) options.takeFailed(error);
    return none;
  } finally {
    // What `ask` did not call kept is not.
    counted.resolve(false);
    refresh(options, turn.application);
  }
}

/** Whether the person changed what a yes was for before they gave it, which is no failure. */
const overtakenBy = (error: unknown): boolean =>
  [NotAtWork, NotForkable, NotForOriginal].some((known) => error instanceof known);

/** Shows a request whose yes `make` keeps, together with what it makes, under the request's number. */
async function making<A>(
  { workspace, takeFailed }: Pick<JobRunOptions, "workspace" | "takeFailed">,
  hears: Hears,
  asking: Asking,
  make: (number: number) => Promise<A>,
): Promise<Made<A>> {
  const { turn, counted } = asking;
  const heard = await hears(asking);
  if (typeof heard !== "object") return { ended: "unanswered" };
  const { number, given } = heard;
  const keep = (how: ApprovalAnswer) => workspace(answerApproval(turn.run, number, how));
  if (given?.allowed !== true) {
    const ended = given === undefined ? "unanswered" : "refused";
    await keep(ended);
    counted.resolve(ended === "refused");
    return { ended };
  }
  try {
    const made = await make(number);
    counted.resolve(true);
    return { made };
  } catch (error) {
    if (turn.ended.aborted) return { ended: "unanswered" };
    if (!overtakenBy(error)) takeFailed(error);
    await keep("overtaken");
    return { ended: "overtaken" };
  }
}

/** Asks about what the agent suggests, whose yes is kept with what it makes. */
const makingFor =
  (options: JobRunOptions, hears: Hears): Approvals["askingToMake"] =>
  (turn) =>
  <A>(ask: HarnessAsk, gone: AbortSignal, make: (number: number) => Promise<A>) =>
    told<Made<A>>(options, turn, { ended: "unanswered" }, (counted) => {
      const over = AbortSignal.any([turn.ended, gone]);
      return making(options, hears, { turn, ask, makes: true, over, counted }, make);
    });

/** Asks about the applications the agent suggests. A yes and what it adds are kept together. */
function addingFor(options: JobRunOptions, asks: Approvals["askingToMake"]) {
  const { workspace, adds = (adding) => workspace(adding) } = options;
  return (turn: AskingTurn): AskToAdd =>
    async (ask, gone) => {
      const how = await asks(turn)(ask, gone, (number) =>
        adds(answerAdding(turn.run, number, addProposed(ask)), turn.application),
      );
      return "made" in how ? { added: how.made } : how;
    };
}

/** Asks about the messages the agent wrote for others. A yes and the message are kept together. */
function sendingFor({ workspace }: JobRunOptions, asks: Approvals["askingToMake"]) {
  return (turn: AskingTurn): AskToSend =>
    async (ask, gone, send) => {
      const how = await asks(turn)(ask, gone, (number) =>
        passes.pass(ask.to, () => workspace(answerWith(turn.run, number, send))),
      );
      return "made" in how ? "sent" : how.ended;
    };
}

/** The answers on their way into their runs, each until it is kept or `ANSWERS_MS` after its turn. */
function answering() {
  const pressed = new Map<Held, Promise<boolean>>();
  return {
    press: (found: Held, answer: AskAnswer): Promise<boolean> => {
      const late = Promise.withResolvers<boolean>();
      const ends = () => void setTimeout(late.resolve, ANSWERS_MS, false).unref();
      found.turn.ended.addEventListener("abort", ends, { once: true });
      const over = Promise.race([found.counts, late.promise]);
      pressed.set(
        found,
        over.finally(() => pressed.delete(found)),
      );
      found.settle(answer);
      return over;
    },
    kept: async (run: number): Promise<void> => {
      await Promise.all([...pressed].flatMap(([each, over]) => (each.run === run ? [over] : [])));
    },
  };
}

export function approvals(options: JobRunOptions): Approvals {
  const { workspace } = options;
  const held = new Set<Held>();
  const answers = answering();
  const hears = hearing(options, held);
  const askingToMake = makingFor(options, hears);
  const ask = async (asking: Asking, stands: Parameters<AskPerson>[2]): Promise<AskEnded> => {
    const { turn, over, counted } = asking;
    const heard = await hears(asking);
    if (typeof heard !== "object") return heard === undefined ? UNANSWERED : UNHEARD;
    const { number, given } = heard;
    const keep = (how: ApprovalAnswer) => workspace(answerApproval(turn.run, number, how));
    const how = await endingOf(given, stands, () => keep("unanswered"));
    await keep(how);
    const answer = how === "overtaken" || given === undefined ? NO : given;
    // The agent went while the yes was being kept, so it never heard it.
    const unheard = over.aborted && how === "allowed";
    if (unheard) await workspace(yesNotHeard(turn.run, number));
    counted.resolve(!unheard && (how === "allowed" || how === "refused"));
    if (!over.aborted) return { answer, ended: how };
    return unheard ? UNHEARD : UNANSWERED;
  };
  const askingHow: Approvals["askingHow"] = (turn) => (wanted, gone, stands) =>
    told(options, turn, UNANSWERED, (counted) =>
      ask({ turn, ask: wanted, over: AbortSignal.any([turn.ended, gone]), counted }, stands),
    );
  return {
    askingHow,
    askingToMake,
    askingToAdd: addingFor(options, askingToMake),
    askingToSend: sendingFor(options, askingToMake),
    asking: (turn) => {
      const how = askingHow(turn);
      return async (wanted, gone, stands) => {
        const { answer, unheard } = await how(wanted, gone, stands);
        // No answer until its agent has gone: Kiro takes back what it changed on a no.
        if (unheard && !gone.aborted) await once(gone, "abort");
        return answer;
      };
    },
    waitingApprovals: (application) =>
      [...held]
        .filter(({ turn }) => turn.application === application)
        .map(({ run, number, ask: wanted }) => ({ run, number, ask: wanted })),
    answerApproval: async (application, given) => {
      const found = requestOf(held, application, given);
      if (found === undefined) return false;
      return answers.press(found, given.allowed ? yesTo(found.ask, given) : NO);
    },
    answersKept: answers.kept,
    siteTakenBack: async () => {
      for (const each of held) if (!(await each.turn.onSite())) each.settle(undefined);
    },
    applicationGone: (application) => {
      for (const { ask: wanted, settle } of held)
        if ("to" in wanted && wanted.to === application) settle(undefined);
    },
    pageGone: () => {
      for (const each of held) each.settle(undefined);
    },
  };
}
