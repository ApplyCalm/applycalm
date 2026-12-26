// "Tailor with two models" (T3_FEATURES row 36): one application gets its CV tailored by one model,
// and a fork of it the same CV by another, for the person to compare and keep one (compare-cvs.ts).
import { Data, Effect } from "effect";
import { type AgentChoice, chooseAgent } from "./agent-choices.ts";
import { AT_WORK, statusOf } from "./applications.ts";
import { chooseCv, readyForCv, waitingFit } from "./fit.ts";
import { familyOf, sentOf, siteWords } from "./fork-hold.ts";
import { forkWith, siteFor } from "./forks.ts";
import type { RunEvent } from "./run-events.ts";
import { answerSite, AskChanged, runsOf, waitingAsk } from "./runs.ts";

/** The form a yes is for: its whole address, and whether it is a job board's own. */
export interface FormSite {
  readonly address: string;
  readonly board: boolean;
}

/** What the person agreed to with one press: the CV, its language, the site and the two models. */
export interface TwoModels {
  readonly cv: number;
  readonly language: string;
  /** The form the press confirms for the second application too, or null where none is filled. */
  readonly site: FormSite | null;
  readonly first: AgentChoice;
  readonly second: AgentChoice;
}

/** No CV card of the application waits that two models could take on. */
export class NotForTwo extends Data.TaggedError("NotForTwo")<{ readonly id: number }> {}

type SiteCard = Pick<
  Extract<RunEvent, { kind: "site" }>,
  "address" | "board" | "portal" | "onBoard"
>;

/** The form of `card`. A yes on a portal's card says that it is none (portal.ts). */
const formOf = ({ address, board, portal, onBoard }: SiteCard): FormSite => ({
  address,
  board: (portal ? onBoard : board) === true,
});

const sameForm = (one: FormSite | null, two: FormSite | null) =>
  one?.address === two?.address && one?.board === two?.board;

/**
 * The form a fork of `application` would ask about, or null when it would ask about none. Undefined
 * when that is not the form the person said yes to here, or no fork can be made: the press passes a
 * yes on and never stands for a new one.
 */
const siteAgreed = (application: number) =>
  Effect.gen(function* () {
    const next = yield* siteFor(application);
    if (next === null) return { site: null };
    const site = formOf(next);
    const words = siteWords((yield* runsOf(application)).flatMap((run) => run.events));
    const [card, answer] = words.slice(-2);
    if (next.portal || card?.kind !== "site") return undefined;
    if (answer?.kind !== "siteAnswer" || !answer.confirmed) return undefined;
    return sameForm(formOf(card), site) ? { site } : undefined;
  }).pipe(Effect.catchTag("NotForkable", () => Effect.succeed(undefined)));

/** Whether `application` is still at work, with no form of it sent, not even one that may be. */
const takesTwo = (application: number) =>
  Effect.gen(function* () {
    return AT_WORK.includes(yield* statusOf(application)) && (yield* sentOf(application)) === null;
  });

/**
 * What the person reads before two models tailor the CV of `application`: the form its fork would
 * fill. Undefined while no CV card waits on a confirmed site, or once it has a fork.
 */
export const twoModelsFor = (application: number) =>
  Effect.gen(function* () {
    if ((yield* waitingFit(application)) === undefined) return undefined;
    if (!(yield* takesTwo(application))) return undefined;
    if ((yield* familyOf(application)).length > 1) return undefined;
    if (!(yield* readyForCv(application))) return undefined;
    return yield* siteAgreed(application);
  });

/** Keeps the person's yes to the form `site` for `fork`, whose card asks about that form alone. */
const confirmSite = (fork: number, site: FormSite | null) =>
  Effect.gen(function* () {
    const ask = (yield* waitingAsk(fork))?.ask;
    if (!sameForm(ask === undefined ? null : formOf(ask), site))
      return yield* new AskChanged({ domain: ask?.domain ?? "" });
    if (ask === undefined) return undefined;
    return yield* answerSite(fork, { domain: ask.domain, asked: ask.at, confirmed: true });
  });

/**
 * Keeps the CV the person chose on the waiting card of `application` for two versions of it, and
 * answers the number of the fork that holds the second. Both are due their tailoring turn then. It
 * is kept whole or not at all.
 */
export const tailorWithTwo = (workspace: string, application: number, given: TwoModels) =>
  forkWith(workspace, application, (fork) =>
    Effect.gen(function* () {
      // It may have been sent or put away since the person opened the dialog, here or on a phone.
      const alone = (yield* familyOf(fork)).length === 2 && (yield* takesTwo(application));
      const ready = alone && (yield* readyForCv(application));
      if (!ready || (yield* siteAgreed(application)) === undefined)
        return yield* new NotForTwo({ id: application });
      yield* confirmSite(fork, given.site);
      yield* chooseAgent(application, given.first);
      yield* chooseAgent(fork, given.second);
      yield* chooseCv(application, given.cv, given.language, fork);
      return yield* chooseCv(fork, given.cv, given.language, application);
    }),
  );
