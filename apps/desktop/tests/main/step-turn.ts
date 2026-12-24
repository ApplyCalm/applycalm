// A turn whose tab is made up, and a person who answers each of its cards by hand, for the tests of
// "Ask before each step" (step-asks.test.ts, step-round.test.ts).
import type { ActResult } from "@applycalm/browser-engine/act";
import type { Act } from "@applycalm/browser-engine/guard/act";
import type { ApprovalAnswer } from "@applycalm/core/run-events";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { askedSteps, type StepAsking, type StepWork } from "../../src/main/step-asks.ts";
import type { RoundStep } from "../../src/main/step-round.ts";

export const LIMIT = { timeout: 20_000 };
const LONG = 5_000;
export const NO = { refused: "not_allowed" };
export const WAITS = { refused: "waits_for_yes" };

// Made-up data only (AGENTS.md, rule 8).
export const EMAIL = { kind: "type", ref: "e1", text: "mira@example.com" } as const;
export const PHONE = { kind: "type", ref: "e2", text: "020 7946 0000" } as const;
export const NEXT: Act = { kind: "click", ref: "e3" };
/** The page's own value for "Berlin", in a list it draws, which a yes takes by its words alone. */
export const CITY = { kind: "select", ref: "e4", option: "ber" } as const;
export const SUBMIT: Act = { kind: "click", ref: "e9" };
export const PRIVATE: Act = { kind: "type", ref: "e8", text: "1990-01-01" };
export const DOWN: Act = { kind: "scroll", direction: "down" };

interface Card {
  readonly steps: readonly string[];
  readonly gone: AbortSignal;
  readonly answer: (given: ApprovalAnswer) => Promise<void>;
}

/** The person, whose cards name each step as `nameOf` does and wait for an answer by hand. */
function personOf(nameOf: (action: Act) => string) {
  const cards: Card[] = [];
  let shown = Promise.withResolvers<Card>();
  const ask = async (
    steps: readonly RoundStep[],
    gone: AbortSignal,
    stands: () => Promise<boolean>,
  ) => {
    const { promise, resolve } = Promise.withResolvers<ApprovalAnswer>();
    gone.addEventListener("abort", () => resolve("unanswered"), { once: true });
    const answer = async (given: ApprovalAnswer) =>
      resolve(given === "allowed" && !(await stands()) ? "overtaken" : given);
    const card = { steps: steps.map(({ step }) => nameOf(step)), gone, answer };
    cards.push(card);
    shown.resolve(card);
    shown = Promise.withResolvers<Card>();
    return promise;
  };
  return { cards, ask, nextCard: () => shown.promise };
}

/**
 * A tab whose elements are named by their refs, and a person who answers each card by hand. In a turn
 * that fills nothing, the tab's steps don't wait for each other, and no act gives the tab away.
 */
export function turn({ fills = true, ...over }: Partial<StepAsking> & { fills?: boolean } = {}) {
  const shown = { e1: "Email", e2: "Phone", e3: "Next", e4: "City", e5: "Office" };
  const names = new Map(Object.entries(shown));
  const did: string[] = [];
  const after: string[] = [];
  const seen = { asks: true, words: 0, theirs: false };
  // What runs before the page tells what an act is on, and while the act changes it, and the elements whose next look opens a box.
  const looking = new Map<string, () => Promise<unknown>>();
  const during = new Map<string, () => Promise<unknown>>();
  const opens = new Set<string>();
  const unheard: string[] = [];
  // The elements the page no longer shows as the agent read them.
  const gone = new Set<string>();
  const nameOf = (action: Act) =>
    "ref" in action ? (names.get(action.ref) ?? action.ref) : "page";
  const { cards, ask, nextCard } = personOf(nameOf);
  const act: StepWork["act"] = async (action, before) => {
    const result = await took(action, before);
    return opens.delete(nameOf(action)) ? { ...result, openedBox: true } : result;
  };
  const took: StepWork["act"] = async (action, before) => {
    if (seen.theirs) return { refused: "persons_tab" };
    if (action === SUBMIT) return { handoff: "button_needs_human" };
    if (action === PRIVATE) return { refused: "sensitive_field" };
    const name = nameOf(action);
    await looking.get(name)?.();
    if (gone.has(name)) return { refused: "unknown_element" };
    if (action.kind !== "scroll") {
      const control = { role: "textbox", name, tag: "input", inForm: true };
      const stopped = before?.({ address: "https://jobs.example.com/apply", control });
      if (stopped !== undefined) return { refused: stopped };
    }
    if (before !== undefined && action.kind === "select" && action.option === CITY.option)
      return { refused: "no_such_option" };
    did.push(name);
    await during.get(name)?.();
    return { acted: true };
  };
  const work: StepWork = {
    act,
    after: async (action, result) => {
      after.push(`${nameOf(action)} ${Object.keys(result).join()}`);
      // A refused button gives the person the tab.
      if (fills && "handoff" in result) seen.theirs = true;
      return result;
    },
    inTurn: fills ? oneAtATime().inTurn : (step) => step(),
  };
  const steps = askedSteps(work, {
    asks: async () => seen.asks,
    ask,
    words: async () => seen.words,
    unheard: async (action, result) => {
      unheard.push(`${nameOf(action)} ${Object.keys(result).join()}`);
    },
    gatherMs: 20,
    holdMs: LONG,
    awayMs: LONG,
    ...over,
  });
  return { steps, names, did, after, cards, seen, nextCard, looking, during, opens, unheard, gone };
}

export const all = (acts: readonly Promise<ActResult>[]) => Promise.all(acts);
