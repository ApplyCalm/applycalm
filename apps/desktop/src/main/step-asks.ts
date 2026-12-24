// "Ask before each step" (ARCHITECTURE §4.4): each act of the agent that changes the page waits for
// the person's yes on a card. The guard judges an act first and once more after the yes, so a card
// never shows what it refuses and a yes lets nothing past it. Acts the agent sends at the same time
// share one card. Nothing waits in the queue of the tab's steps while the person reads.
import { setTimeout as pause } from "node:timers/promises";
import type { ActResult, ActScope } from "@applycalm/browser-engine/act";
import type { Act } from "@applycalm/browser-engine/guard/act";
import type { ActAt, YesRefusal } from "@applycalm/browser-engine/refusals";
import type { ApprovalAnswer } from "@applycalm/core/run-events";
import {
  agreedAt,
  keyOfStep,
  placeOfStep,
  plainStep,
  refusedStep,
  type Step,
} from "./asked-step.ts";
import {
  answerPart,
  callsOf,
  isStep,
  leftPart,
  type Round,
  type RoundPart,
  type RoundStep,
  type StepCall,
  stepCall,
  waiting,
} from "./step-round.ts";

/** What a turn does with its tab, one step after the other. */
export interface StepWork {
  /** Takes an act, or stops it as `before` says once the guard allowed it. */
  readonly act: (action: Act, before?: ActScope["before"]) => Promise<ActResult>;
  /** What the turn keeps or does once an act came out, and what its agent hears. */
  readonly after: (action: Act, result: ActResult) => Promise<ActResult>;
  /** Runs a step once those before it ended. */
  readonly inTurn: <A>(step: () => Promise<A>) => Promise<A>;
}

export interface StepAsking {
  /** Whether the person wants to be asked, read afresh for each step. */
  readonly asks: () => Promise<boolean>;
  /** Shows the card of `steps` until it is answered or `gone`, and tells how it ended. */
  readonly ask: (
    steps: readonly RoundStep[],
    gone: AbortSignal,
    stands: () => Promise<boolean>,
  ) => Promise<ApprovalAnswer>;
  /** How many messages the person sent into the turn. A new one can change their mind. */
  readonly words: () => Promise<number>;
  /** Hears of a step that ran after its call left, as the agent may never ask what came of it. */
  readonly unheard: (step: Step, result: ActResult) => Promise<void>;
  /** How long a card waits for one more step. */
  readonly gatherMs: number;
  /** How long a call waits for the person, which its harness has to allow. */
  readonly holdMs: number;
  /** How long a card waits before the agent is told to end its turn. */
  readonly awayMs: number;
}

/** The steps of a turn's tab, each act asked about first while the person wants that. */
export interface AskedSteps {
  readonly act: (action: Act) => Promise<ActResult>;
  /** Runs a read once no act the agent sent before it waits. */
  readonly read: <A>(step: () => Promise<A>) => Promise<A>;
  /** Runs a move to another page the same way, which takes back a card no call waits for. */
  readonly move: <A>(step: () => Promise<A>) => Promise<A>;
  /** Takes back the card that waits, if one does. */
  readonly withdraw: () => void;
}

const REFUSED = {
  refused: "not_allowed",
  unanswered: "no_yes_came",
  overtaken: "changed_since_yes",
} as const;

const nameOf = ({ step, at }: Pick<RoundStep, "step" | "at">) => refusedStep(step, at);

/**
 * The no's of a turn. A step refused by itself, or twice among others, gets no card again, and one
 * refused once among others gets one only by itself. While no one is asked, a single no holds.
 */
function noesOf(words: StepAsking["words"]) {
  const kept = new Map<string, number>();
  const places = new Set<string>();
  let heard = 0;
  const current = async () => {
    const now = await words();
    if (now !== heard) for (const each of [kept, places]) each.clear();
    heard = now;
  };
  return {
    none: () => kept.size === 0,
    add: async (part: RoundStep, shared: boolean) => {
      await current();
      kept.set(nameOf(part), (kept.get(nameOf(part)) ?? 0) + (shared ? 1 : 2));
      places.add(placeOfStep(part.at));
    },
    /** Whether the person refused a step on the element of `at`, by whatever name of its option. */
    onSame: (at: ActAt) => places.has(placeOfStep(at)),
    holds: async (part: Pick<RoundStep, "step" | "at">, asks: boolean) => {
      if (kept.size === 0) return false;
      await current();
      return (kept.get(nameOf(part)) ?? 0) >= (asks ? 2 : 1);
    },
    /** The steps of `steps`, sent together, which the person refused among others before. */
    again: async (steps: readonly RoundStep[]) => {
      if (kept.size === 0 || steps.length < 2) return [];
      await current();
      return steps.filter((part) => kept.has(nameOf(part)));
    },
  };
}

/** Looks at steps as the guard sees them, and carries the word of a box the page opened then. */
function looksOf({ act }: StepWork) {
  let opened = false;
  return {
    /** Looks at `step`, and leaves the page as it is. */
    at: async (step: Step) => {
      const seen: ActAt[] = [];
      const { openedBox = false, ...result } = await act(step, (at) => {
        seen.push(at);
        return "waits_for_yes";
      });
      opened ||= openedBox;
      const waits = "refused" in result && result.refused === "waits_for_yes";
      return { result, at: waits ? seen.at(-1) : undefined };
    },
    /** `result`, and that the page opened a box. The agent hears nothing more of the person's tab. */
    told: (result: ActResult): ActResult => {
      if (!opened || ("refused" in result && result.refused === "persons_tab")) return result;
      opened = false;
      return { ...result, openedBox: true };
    },
  };
}

type Looks = ReturnType<typeof looksOf>;

/** Takes the step of `part` where the guard allows it still, on the element the card named. */
async function takeAgreed(work: StepWork, { step, at }: Omit<RoundStep, "calls">) {
  const agreed = agreedAt(at);
  const result = await work.act(step, (now) =>
    agreedAt(now) === agreed ? undefined : REFUSED.overtaken,
  );
  // An element the page no longer shows as the agent read it is not the one on the card either.
  const gone = "refused" in result && result.refused === "unknown_element";
  return work.after(step, gone ? { ...result, refused: REFUSED.overtaken } : result);
}

/** Whether the page still shows one of `steps` where its card named it. */
async function anyStands(work: StepWork, looks: Looks, steps: readonly RoundStep[]) {
  for (const { step, at } of steps) {
    const now = await work.inTurn(() => looks.at(step));
    if (now.at !== undefined && agreedAt(now.at) === agreedAt(at)) return true;
  }
  return false;
}

/** What a turn's cards share: its no's, its looks and what came of steps whose calls had left. */
interface Shared {
  readonly noes: ReturnType<typeof noesOf>;
  readonly looks: Looks;
  /** For the agent's next call of each step, by the step. */
  readonly kept: Map<string, (call: StepCall) => void>;
}

/** Ends the steps of a card as the person answered it, each once. */
function endsOf(work: StepWork, asking: StepAsking, { noes, looks, kept }: Shared) {
  const tell = ({ parts }: Round, part: RoundPart, answer: (call: StepCall) => void) => {
    // Gone from its card first, so the agent's next call of the step is a new one.
    parts.splice(parts.indexOf(part), 1);
    if (!answerPart(part, answer)) kept.set(keyOfStep(part.step), answer);
  };
  const give = (round: Round, part: RoundPart, result: ActResult) =>
    tell(round, part, (call) => call.give(result));
  const refuse = (round: Round, part: RoundPart, refused: YesRefusal) =>
    give(round, part, looks.told({ refused }));
  /** Runs `part` within the tab's turn, so a read after it finds what came of it told. */
  const taking = (round: Round, part: RoundPart, came: () => Promise<ActResult>) =>
    work.inTurn(async () => {
      for (const call of part.calls) call.starts();
      // A result of its own, so the run can tell that it was kept already.
      const result = { ...looks.told(await came()) };
      if (waiting(part.calls).length === 0) await asking.unheard(part.step, result);
      give(round, part, result);
    });
  const end = async (round: Round, part: RoundPart, how: ApprovalAnswer, shared: boolean) => {
    if (!isStep(part))
      return how === "unanswered"
        ? refuse(round, part, REFUSED.unanswered)
        : taking(round, part, () => work.after(part.step, part.given));
    if (how === "allowed") return taking(round, part, () => takeAgreed(work, part));
    if (how === "refused") await noes.add(part, shared);
    refuse(round, part, REFUSED[how]);
  };
  return { tell, refuse, end };
}

/** Runs the cards of a turn, one at a time. */
function cardsOf(work: StepWork, asking: StepAsking) {
  const shared: Shared = {
    noes: noesOf(asking.words),
    looks: looksOf(work),
    kept: new Map(),
  };
  const { noes, looks } = shared;
  const { tell, refuse, end } = endsOf(work, asking, shared);
  const state: { round?: Round; looking: number } = { looking: 0 };

  const gathered = async (round: Round) => {
    for (let seen = 0; !round.closed && (state.looking > 0 || round.parts.length !== seen);) {
      seen = round.parts.length;
      await pause(asking.gatherMs);
    }
    round.closed = true;
    for (const part of await noes.again(round.parts.filter(isStep)))
      refuse(round, part, REFUSED.refused);
    return round.parts.filter(isStep);
  };
  const settle = async (round: Round) => {
    const steps = await gathered(round);
    const gone = AbortSignal.any([round.withdrawn.signal, AbortSignal.timeout(asking.awayMs)]);
    const how =
      steps.length === 0
        ? "refused"
        : await asking.ask(steps, gone, () => anyStands(work, looks, steps));
    // The person's yes is to what their card showed, and to nothing else that may be in the round.
    for (const part of round.parts.filter((each) => !isStep(each) || steps.includes(each))) {
      try {
        await end(round, part, how, steps.length > 1);
      } catch (error) {
        tell(round, part, (call) => call.fail(error));
      }
    }
  };
  const open = (): Round => {
    const { promise: over, resolve } = Promise.withResolvers<void>();
    const round: Round = { parts: [], closed: false, over, withdrawn: new AbortController() };
    void settle(round)
      .catch((error: unknown) => {
        for (const call of callsOf(round)) call.fail(error);
      })
      .finally(() => {
        delete state.round;
        resolve();
      });
    return round;
  };
  return {
    ...shared,
    state,
    /** Puts `part` in the round that gathers, or gives false when that one closed meanwhile. */
    join: (part: RoundPart): boolean => {
      const round = (state.round ??= open());
      if (round.closed) return false;
      round.parts.push(part);
      // The tab can go to the person at that act, so no step after it is asked about with these.
      if (!isStep(part)) round.closed = true;
      for (const call of part.calls) call.waits();
      return true;
    },
  };
}

type Cards = ReturnType<typeof cardsOf>;

/** Takes `step` for `call` in the tab's turn, or puts it on the card. Gives whether it did either. */
async function takeOrAsk(work: StepWork, asking: StepAsking, cards: Cards, of: Taking) {
  const { step, call } = of;
  const { state, noes, looks, join } = cards;
  // A call that left as it waited for the tab has its step sent again, so nothing runs for it.
  if (call.over()) return true;
  if (state.round?.closed === true) return false;
  const asks = state.round !== undefined || (await asking.asks());
  const take = async () => work.after(step, await work.act(step));
  if (!asks && noes.none()) {
    if (call.starts()) call.give(await take());
    return true;
  }
  const { result, at } = await looks.at(step);
  if (at === undefined) {
    // The tab goes to the person at a refused button, so the steps before it come first.
    if (state.round !== undefined && "handoff" in result)
      return join({ step, given: result, calls: [call] });
    if (call.starts()) call.give(looks.told(await work.after(step, result)));
  } else if (await noes.holds({ step, at }, asks))
    call.give(looks.told({ refused: REFUSED.refused }));
  else if (asks) return join({ step, at, calls: [call] });
  else if (call.starts()) {
    // No card showed this one, so it need not hold to its words, but for where the person said no.
    const held = noes.onSame(at);
    const came = held ? takeAgreed(work, { step, at }) : take();
    call.give(looks.told(await came));
  }
  return true;
}

interface Taking {
  readonly step: Step;
  readonly call: StepCall;
}

export function askedSteps(work: StepWork, asking: StepAsking): AskedSteps {
  const cards = cardsOf(work, asking);
  const { state, kept } = cards;

  const take = async ({ step, call }: Taking) => {
    state.looking += 1;
    try {
      while (!call.over()) {
        const part = leftPart(state.round, step);
        part?.calls.push(call);
        if (part !== undefined) return call.waits();
        const came = kept.get(keyOfStep(step));
        kept.delete(keyOfStep(step));
        if (came !== undefined) return came(call);
        if (state.round?.closed === true) {
          call.waits();
          await state.round.over;
        } else if (await work.inTurn(() => takeOrAsk(work, asking, cards, { step, call }))) return;
      }
    } catch (error) {
      call.fail(error);
    } finally {
      state.looking -= 1;
    }
  };
  const between = async <A>(step: () => Promise<A>, withdraws: boolean): Promise<A> => {
    for (;;) {
      const { round } = state;
      const calls = round === undefined ? [] : callsOf(round);
      if (round !== undefined && calls.length > 0) {
        await Promise.race([round.over, Promise.allSettled(calls.map(({ answer }) => answer))]);
        continue;
      }
      if (round !== undefined && withdraws) {
        round.withdrawn.abort();
        await round.over;
        continue;
      }
      const ran = await work.inTurn(async () => {
        const now = state.round;
        const blocks = now !== undefined && (withdraws || callsOf(now).length > 0);
        return blocks ? undefined : { value: await step() };
      });
      if (ran === undefined) continue;
      // The agent sees the page anew, so what came of an older call answers no new one.
      kept.clear();
      return ran.value;
    }
  };
  return {
    act: async (action) => {
      if (action.kind === "scroll")
        return work.inTurn(async () => work.after(action, await work.act(action)));
      const call = stepCall(asking.holdMs);
      void take({ step: plainStep(action), call });
      return call.answer;
    },
    read: (step) => between(step, false),
    move: (step) => between(step, true),
    withdraw: () => state.round?.withdrawn.abort(),
  };
}
