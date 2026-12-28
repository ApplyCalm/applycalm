// The questions of Your turn, one step at a time: first each question that several forms ask, once,
// and then each application with the questions that are its own. The step in hand keeps what it
// showed, so a form that comes to ask the same takes nothing from under the person.
import type { AskedQuestion } from "../../shared/asked-questions.ts";
import { type InHand, rowShown } from "./turn-route.ts";

type Named = Pick<AskedQuestion, "application" | "number">;

/** One question of one application. Its number stays its own for good (core, questions.ts). */
export const askKey = ({ application, number }: Named): string =>
  `${application}/${String(number)}`;

/** What the person set and wrote so far. */
export interface PersonSet {
  /** Their ticks, by question: whether its form goes with the others. */
  readonly ticks: ReadonlyMap<string, boolean>;
  /** The questions a shared answer was begun for, by what they share. */
  readonly begunFor: ReadonlyMap<string, ReadonlySet<string>>;
  /** Whether they began an answer to it on its own card. */
  readonly begun: (ask: AskedQuestion) => boolean;
}

/** One answer for several forms. `asks` are all that ask it, and `to` those it goes to. */
export interface TogetherStep {
  readonly kind: "together";
  readonly id: string;
  readonly same: string;
  readonly asks: readonly AskedQuestion[];
  readonly to: readonly AskedQuestion[];
}

/** An application's own card, without the questions another step asks. */
export interface OwnStep {
  readonly kind: "own";
  readonly id: string;
  readonly hides: ReadonlySet<number>;
  /** Its questions there that other forms ask too, by their numbers. */
  readonly alsoAsked: ReadonlyMap<number, readonly AskedQuestion[]>;
  readonly shows: readonly string[];
}
export type QuestionStep = TogetherStep | OwnStep;

/** The step in hand. */
export interface Hand extends InHand {
  /** The questions it showed as it came up, once it did. */
  readonly showed?: ReadonlySet<string>;
}

export const togetherId = (same: string): string => `same ${same}`;

/** Whether `ask` goes with the others: as the person ticked it, or while nothing speaks for its own. */
function goesAlong(ask: AskedQuestion, set: PersonSet, hand: Hand | undefined): boolean {
  const [key, same = ""] = [askKey(ask), ask.same];
  const ticked = set.ticks.get(key);
  if (ticked !== undefined) return ticked;
  if (set.begun(ask)) return false;
  // One that comes later has no tick, so no answer goes to a form the person has not seen.
  const seen = (hand?.id === togetherId(same) ? hand.showed : undefined) ?? set.begunFor.get(same);
  if (seen !== undefined) return seen.has(key);
  return hand?.id !== ask.application || hand.showed?.has(key) !== true;
}

/** The questions that several forms ask. The one in hand stays while a form waits with it. */
function togetherSteps(
  asked: readonly AskedQuestion[],
  set: PersonSet,
  hand: Hand | undefined,
): readonly TogetherStep[] {
  const shared = Map.groupBy(
    asked.filter(({ same }) => same !== undefined),
    ({ same = "" }) => same,
  );
  return [...shared].flatMap(([same, asks]): TogetherStep[] => {
    const to = asks.filter((ask) => goesAlong(ask, set, hand));
    const id = togetherId(same);
    return to.length > 1 || hand?.id === id ? [{ kind: "together", id, same, asks, to }] : [];
  });
}

/** Every step, for the `applications` that wait with a question. */
export function stepsOf(
  applications: readonly string[],
  asked: readonly AskedQuestion[],
  set: PersonSet,
  hand: Hand | undefined,
): readonly QuestionStep[] {
  const together = togetherSteps(asked, set, hand);
  const elsewhere = new Set(together.flatMap(({ to }) => to.map(askKey)));
  const own = applications.flatMap((id): OwnStep[] => {
    const asks = asked.filter(({ application }) => application === id);
    const shows = asks.filter((ask) => !elsewhere.has(askKey(ask)));
    // One with no question here waits with a card of the agent's own setup, or for the next read.
    if (asks.length > 0 && shows.length === 0) return [];
    const hides = new Set(asks.filter((ask) => !shows.includes(ask)).map(({ number }) => number));
    const alsoAsked = new Map(
      shows.flatMap((ask) => {
        const others = asked.filter(
          (other) => ask.same !== undefined && other.same === ask.same && other !== ask,
        );
        return others.length === 0 ? [] : [[ask.number, others] as const];
      }),
    );
    return [{ kind: "own", id, hides, alsoAsked, shows: shows.map(askKey) }];
  });
  return [...together, ...own];
}

/** The step where `application` asks, the shared one first. */
export const stepFor = (
  steps: readonly QuestionStep[],
  application: string | undefined,
): QuestionStep | undefined =>
  steps.find((step) =>
    step.kind === "own"
      ? step.id === application
      : step.to.some((ask) => ask.application === application),
  );

/** What `step` keeps as it is in hand. An own card only gains questions, and a shared one none. */
function showedOf(step: QuestionStep, hand: Hand | undefined, set: PersonSet): ReadonlySet<string> {
  const before = hand?.id === step.id ? hand.showed : undefined;
  if (step.kind === "own") return new Set([...(before ?? []), ...step.shows]);
  return before ?? set.begunFor.get(step.same) ?? new Set(step.asks.map(askKey));
}

/** The step to show after `hand`: the same while it is there, or the one that took its place. */
export function handOf(
  steps: readonly QuestionStep[],
  set: PersonSet,
  hand: Hand | undefined,
): { readonly step: QuestionStep; readonly hand: Hand } | undefined {
  const shown = rowShown(steps, hand);
  const step = steps.find(({ id }) => id === shown?.id);
  if (shown === undefined || step === undefined) return undefined;
  return { step, hand: { ...shown, showed: showedOf(step, hand, set) } };
}

/** Whether both are the same step at the same place with the same questions. */
export const sameHand = (one: Hand | undefined, other: Hand): boolean =>
  one !== undefined &&
  one.id === other.id &&
  one.at === other.at &&
  one.showed?.size === other.showed?.size;

/** An answer to start from, and whose form it was written for. */
export interface DraftFor {
  readonly text: string;
  readonly asks: readonly AskedQuestion[];
}

/**
 * The drafts for `to`, which `words` gives for each form. One that all of them share is `agreed`.
 * Where they differ, or a form has none, the person picks one by its employer.
 */
export function draftsFor(
  to: readonly AskedQuestion[],
  words: (ask: AskedQuestion) => string,
): { readonly agreed: string; readonly differ: readonly DraftFor[] } {
  const drafts = [...Map.groupBy(to, (ask) => words(ask).trim())].map(([text, asks]) => ({
    text,
    asks,
  }));
  const [only] = drafts;
  if (drafts.length <= 1) return { agreed: only?.text ?? "", differ: [] };
  return { agreed: "", differ: drafts.filter(({ text }) => text !== "") };
}
