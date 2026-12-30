// How a turn's steps in the tab ask the person first (step-asks.ts, ARCHITECTURE §4.4): where the
// mode is read, whose card it is, and what ends it as a no.
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { personsWordsInto } from "@applycalm/core/message-steer";
import { confirmedSite } from "@applycalm/core/runs";
import { stepModeOf } from "@applycalm/core/step-modes";
import { askedStep } from "./asked-step.ts";
import type { TabRun, TurnRun } from "./job-browser.ts";
import { actUnheard } from "./job-calls.ts";
import type { Runs } from "./job-tools.ts";
import { harnessOf, type RunAgent } from "./run-agent.ts";
import { type AskedSteps, askedSteps, type StepAsking, type StepWork } from "./step-asks.ts";

/** How long a card waits for the next step an agent sends beside the one before it. */
const GATHER_MS = 250;
/** Under the 120 seconds most harnesses are told a tool may take (job-tools.ts). */
const HOLD_MS = 100_000;
/** For the two that take no such setting, whose own limit can be 60 seconds. */
const SHORT_HOLD_MS = 45_000;
/** The agent calls again while a card waits, which uses its plan, so it is told to stop in time. */
export const AWAY_MS = 20 * 60_000;

/** How long one call of `agent` may wait for the person. */
export const holdOf = (agent: RunAgent) =>
  ["antigravity", "kiro"].includes(harnessOf(agent)) ? SHORT_HOLD_MS : HOLD_MS;

type Sharing = Pick<Runs, "options" | "approvals">;

/**
 * Makes the steps of the turn `scope`. `taken` is aborted once the person has its tab. Once its agent
 * `looked` at another application, each step asks whatever the mode is (turn-looks.ts).
 */
export function turnSteps(
  { options, approvals }: Sharing,
  scope: Pick<TurnRun, "application" | "run" | "cwd" | "ended" | "agent">,
  taken: () => AbortSignal | undefined,
  looked: () => boolean,
): (work: StepWork) => AskedSteps {
  const { workspace } = options;
  const { application, run, ended } = scope;
  const byMode = async () =>
    ((await workspace(stepModeOf(application))) ?? options.stepMode?.()) === "ask";
  const ask: StepAsking["ask"] = async (steps, gone, stands) => {
    // A site the person took back, or a job they skipped, takes the yes of its cards with it.
    const onSite = async () => {
      if (!AT_WORK.includes(await workspace(statusOf(application)))) return false;
      const { sites } = await workspace(confirmedSite(application));
      return steps.every(({ at }) => onConfirmedSite(at.address, sites));
    };
    const theirs = taken();
    const over = theirs === undefined ? gone : AbortSignal.any([gone, theirs]);
    const asking = approvals.askingHow({ application, run, ended, onSite });
    const shown = steps.map(({ step, at }) => askedStep(step, at));
    const why = looked() && !(await byMode()) ? ({ afterLook: true } as const) : {};
    return (await asking({ kind: "steps", steps: shown, ...why }, over, stands)).ended;
  };
  const asks = async () => looked() || (await byMode());
  const words = () => workspace(personsWordsInto(run));
  const unheard = actUnheard(options, scope);
  const waits = { gatherMs: GATHER_MS, holdMs: holdOf(scope.agent), awayMs: AWAY_MS };
  return (work) => askedSteps(work, { asks, ask, words, unheard, ...waits });
}

/** `tab`, the tools of a turn that fills nothing, with each step asked about first. */
export function askedTab(tab: TabRun, stepsOf: (work: StepWork) => AskedSteps) {
  // The reads of the application's tab wait for each other already.
  const steps = stepsOf({
    act: tab.act,
    after: async (_, result) => result,
    inTurn: (step) => step(),
  });
  const asked: TabRun = {
    handsOver: tab.handsOver,
    snapshot: () => steps.read(tab.snapshot),
    navigate: (target) => steps.move(() => tab.navigate(target)),
    act: (action) => steps.act(action),
  };
  return { asked, withdraw: steps.withdraw };
}
