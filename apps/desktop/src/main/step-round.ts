// The steps one card asks about (step-asks.ts), and the agent's calls that wait for them. A harness
// ends a call that takes too long, so a call can leave its step before the person answers. What
// comes of the step is then kept for the agent's next call of it.
import type { ActResult } from "@applycalm/browser-engine/act";
import type { ActAt } from "@applycalm/browser-engine/refusals";
import type { Step } from "./asked-step.ts";

const WAITS: ActResult = { refused: "waits_for_yes" };

/** One call of the agent, which hears of its step, or that the step still waits. */
export interface StepCall {
  readonly answer: Promise<ActResult>;
  readonly give: (result: ActResult) => void;
  readonly fail: (error: unknown) => void;
  /** Lets the call wait on the person from now on, for as long as its harness allows. */
  readonly waits: () => void;
  /** Whether the call has its answer, or left without one. */
  readonly over: () => boolean;
}

export function stepCall(holdMs: number): StepCall {
  const { promise, resolve, reject } = Promise.withResolvers<ActResult>();
  let timer: NodeJS.Timeout | undefined;
  let isOver = false;
  const end = (ending: () => void) => {
    clearTimeout(timer);
    isOver = true;
    ending();
  };
  return {
    answer: promise,
    give: (result) => end(() => resolve(result)),
    fail: (error) => end(() => reject(error)),
    waits: () => {
      if (!isOver) timer ??= setTimeout(() => end(() => resolve(WAITS)), holdMs);
    },
    over: () => isOver,
  };
}

/** A step of a card: what it does, where, and the calls that wait for it. */
export interface RoundStep {
  readonly step: Step;
  readonly at: ActAt;
  readonly calls: StepCall[];
  /** The page opened a box as ApplyCalm looked at the step, which its answer tells of. */
  readonly openedBox: boolean;
}

/** An act the guard gave to the person while steps before it wait, so its answer waits too. */
export interface RoundHandoff {
  readonly step: Step;
  readonly given: ActResult;
  readonly calls: StepCall[];
}

export type RoundPart = RoundStep | RoundHandoff;

export interface Round {
  readonly parts: RoundPart[];
  /** Set once its card shows, after which no step joins it. */
  asked: boolean;
  /** Ends once each of its steps is over. */
  readonly over: Promise<void>;
  /** Takes the card back, as when the agent opens another page. */
  readonly withdrawn: AbortController;
}

export const sameStep = (one: Step, other: Step) => JSON.stringify(one) === JSON.stringify(other);

const waiting = (calls: readonly StepCall[]) => calls.filter((call) => !call.over());

/** The calls that still wait for a step of `round`. */
export const callsOf = (round: Round): readonly StepCall[] =>
  round.parts.flatMap(({ calls }) => waiting(calls));

/** The part of `round` for `step` that no call waits for any more. */
export const leftPart = (round: Round | undefined, step: Step): RoundPart | undefined =>
  round?.parts.find((part) => sameStep(part.step, step) && waiting(part.calls).length === 0);

export const isStep = (part: RoundPart): part is RoundStep => "at" in part;

/** Answers the calls that wait for `part`, and tells whether any did. */
export function answerPart({ calls }: RoundPart, tell: (call: StepCall) => void): boolean {
  const left = waiting(calls);
  for (const call of left) tell(call);
  return left.length > 0;
}
