// "Ask before each step" (ARCHITECTURE §4.4): each act of the agent that changes the page waits for
// the person's yes on a card. The guard judges an act first and once more after the yes, so a card
// never shows what it refuses and a yes lets nothing past it. Acts the agent sends at the same time
// share one card. Nothing waits in the queue of the tab's steps while the person reads.
import { setTimeout as pause } from "node:timers/promises";
import type { ActResult, ActScope } from "@applycalm/browser-engine/act";
import type { Act } from "@applycalm/browser-engine/guard/act";
import type { ActAt } from "@applycalm/browser-engine/refusals";
import type { ApprovalAnswer } from "@applycalm/core/run-events";
import { agreedAt, placeOfStep, type Step } from "./asked-step.ts";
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

const nameOf = ({ step, at }: Pick<RoundStep, "step" | "at">) =>
  `${JSON.stringify(step)} ${placeOfStep(at)}`;

/** The no's of a turn. A step refused by itself, or twice among others, gets no card again. */
function noesOf(words: StepAsking["words"]) {
  const kept = new Map<string, number>();
  let heard = 0;
  const current = async () => {
    const now = await words();
    if (now !== heard) kept.clear();
    heard = now;
  };
  return {
    none: () => kept.size === 0,
    add: async (part: RoundStep, shared: boolean) => {
      await current();
      kept.set(nameOf(part), (kept.get(nameOf(part)) ?? 0) + (shared ? 1 : 2));
    },
    holds: async (part: Pick<RoundStep, "step" | "at">) => {
      if (kept.size === 0) return false;
      await current();
      return (kept.get(nameOf(part)) ?? 0) >= 2;
    },
  };
}

/** Looks at a step as the guard sees it, and leaves the page as it is. */
async function lookAt({ act }: StepWork, step: Step) {
  const seen: ActAt[] = [];
  const result = await act(step, (at) => {
    seen.push(at);
    return "waits_for_yes";
  });
  const waits = "refused" in result && result.refused === "waits_for_yes";
  return { result, at: waits ? seen.at(-1) : undefined };
}

/** Takes the step of `part` where the guard allows it still, on the element the card named. */
async function takeAgreed(work: StepWork, { step, at, openedBox }: Omit<RoundStep, "calls">) {
  const agreed = agreedAt(at);
  const result = await work.act(step, (now) =>
    agreedAt(now) === agreed ? undefined : "changed_since_yes",
  );
  const told = await work.after(step, result);
  return openedBox ? { ...told, openedBox: true as const } : told;
}

/** Whether the page still shows one of `steps` where its card named it. */
async function anyStands(work: StepWork, steps: readonly RoundStep[]) {
  for (const { step, at } of steps) {
    const now = await work.inTurn(() => lookAt(work, step));
    if (now.at !== undefined && agreedAt(now.at) === agreedAt(at)) return true;
  }
  return false;
}

/** Runs the cards of a turn, one at a time. */
function cardsOf(work: StepWork, asking: StepAsking) {
  const noes = noesOf(asking.words);
  // What came of steps whose calls had left, for the agent's next call of each.
  const kept = new Map<string, (call: StepCall) => void>();
  const state: { round?: Round; looking: number } = { looking: 0 };

  const tell = ({ parts }: Round, part: RoundPart, answer: (call: StepCall) => void) => {
    // Gone from its card first, so the agent's next call of the step is a new one.
    parts.splice(parts.indexOf(part), 1);
    if (!answerPart(part, answer)) kept.set(JSON.stringify(part.step), answer);
  };
  const outcome = async (part: RoundPart, how: ApprovalAnswer, shared: boolean) => {
    if (!isStep(part))
      return how === "unanswered"
        ? ({ refused: REFUSED.unanswered } as const)
        : work.inTurn(() => work.after(part.step, part.given));
    if (how === "allowed") return work.inTurn(() => takeAgreed(work, part));
    if (how === "refused") await noes.add(part, shared);
    return { refused: REFUSED[how] };
  };
  const settle = async (round: Round) => {
    for (let seen = 0; state.looking > 0 || round.parts.length !== seen;) {
      seen = round.parts.length;
      await pause(asking.gatherMs);
    }
    round.asked = true;
    const steps = round.parts.filter(isStep);
    const gone = AbortSignal.any([round.withdrawn.signal, AbortSignal.timeout(asking.awayMs)]);
    const how = await asking.ask(steps, gone, () => anyStands(work, steps));
    for (const part of round.parts.slice()) {
      try {
        const result = await outcome(part, how, steps.length > 1);
        tell(round, part, (call) => call.give(result));
      } catch (error) {
        tell(round, part, (call) => call.fail(error));
      }
    }
  };
  const open = (): Round => {
    const { promise: over, resolve } = Promise.withResolvers<void>();
    const round: Round = { parts: [], asked: false, over, withdrawn: new AbortController() };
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
    noes,
    kept,
    state,
    join: (part: RoundPart) => {
      state.round ??= open();
      state.round.parts.push(part);
      for (const call of part.calls) call.waits();
    },
  };
}

type Cards = ReturnType<typeof cardsOf>;

/** Takes `step` for `call` in the tab's turn, or puts it on the card. Gives whether it did either. */
async function takeOrAsk(work: StepWork, asking: StepAsking, cards: Cards, of: Taking) {
  const { step, call } = of;
  const { state, noes, join } = cards;
  if (state.round?.asked === true) return false;
  const asks = state.round !== undefined || (await asking.asks());
  if (!asks && noes.none()) {
    call.give(await work.after(step, await work.act(step)));
    return true;
  }
  const { result, at } = await lookAt(work, step);
  const openedBox = result.openedBox === true;
  if (at === undefined) {
    // The tab goes to the person at a refused button, so the steps before it come first.
    if (state.round !== undefined && "handoff" in result)
      join({ step, given: result, calls: [call] });
    else call.give(await work.after(step, result));
  } else if (await noes.holds({ step, at })) call.give({ refused: "not_allowed" });
  else if (asks) join({ step, at, calls: [call], openedBox });
  else call.give(await takeAgreed(work, { step, at, openedBox }));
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
        const came = kept.get(JSON.stringify(step));
        kept.delete(JSON.stringify(step));
        if (came !== undefined) return came(call);
        if (state.round?.asked === true) {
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
      void take({ step: action, call });
      return call.answer;
    },
    read: (step) => between(step, false),
    move: (step) => between(step, true),
    withdraw: () => state.round?.withdrawn.abort(),
  };
}
