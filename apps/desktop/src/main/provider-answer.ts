// The person's yes to the question about their Codex's provider (ARCHITECTURE §3.3). One question
// gives one yes, so a second press of its button while the first is on its way starts nothing.
import { type Confirmed, confirmedTurns, goOn, type NextTurns } from "./job-next.ts";
import type { AnyScope, Current } from "./job-run.ts";
import type { Runs } from "./job-tools.ts";
import { confirmAsk, harnessOf, type ProviderAsk, type RunAgent } from "./run-agent.ts";
import type { Settings } from "../shared/settings.ts";

/** What an application's last turn asked about its provider, and whether a yes still counts. */
export interface ProviderQuestion {
  /** Left out once the person answered, or another turn began. */
  readonly ask?: ProviderAsk;
  /** Whether the turn that asked went on after the person's Hand back, as the next one then does. */
  readonly handedBack?: boolean | undefined;
}

/** The turn a yes goes on with, once what the person agreed to is kept. */
export interface ProviderYes {
  readonly link: string | null;
  readonly confirmed: Confirmed;
  readonly current: Current;
}

/** Closes the question of `application`, whose button may still be on the page, as a turn begins. */
export const closeQuestion = (runs: Runs, application: number) => runs.asked.set(application, {});

/**
 * Keeps what the turn of `scope` asked as its `run` ended, or that it asked nothing. A run that
 * another one took over from says nothing of the question now.
 */
export function keepQuestion(runs: Runs, scope: AnyScope, run: number, ask?: ProviderAsk): void {
  if (runs.latestRun.get(scope.application)?.run !== run) return;
  if (ask === undefined) runs.asked.delete(scope.application);
  else
    runs.asked.set(scope.application, {
      ask,
      handedBack: "handedBack" in scope ? scope.handedBack : undefined,
    });
}

/**
 * What the person agreed to with a yes to `ask`, for a turn of `agent`, or undefined when the
 * application now runs with another agent than the one that asked.
 */
export async function yesTo(
  ask: ProviderAsk | undefined,
  agent: RunAgent,
  settings: Settings,
): Promise<Confirmed | undefined> {
  if (harnessOf(agent) !== "codex" || (ask && agent.providerFile !== ask.file)) return undefined;
  return { recipient: agent.providerFile, ...(await confirmAsk(ask, settings)) };
}

/**
 * Takes the question of `application` as answered, then runs the turn it is due with what `ready`
 * keeps of the yes. After a restart no question is known, so the turn goes on without a yes and asks
 * again. When no turn begins, the card still stands, so the question waits for another press.
 */
export async function answerProvider(
  runs: Runs,
  application: number,
  ready: (ask: ProviderAsk | undefined) => Promise<ProviderYes | undefined>,
  turns: (current: Current) => NextTurns,
): Promise<void> {
  const question = runs.asked.get(application);
  if (question !== undefined && question.ask === undefined) return;
  const taken: ProviderQuestion = {};
  runs.asked.set(application, taken);
  const reopen = () => {
    if (runs.asked.get(application) !== taken) return;
    if (question === undefined) runs.asked.delete(application);
    else runs.asked.set(application, question);
  };
  let goesOn = false;
  try {
    const yes = await ready(question?.ask);
    if (yes === undefined) return;
    goesOn = true;
    const next = confirmedTurns(turns(yes.current), yes.confirmed);
    const turn = () => goOn(next, application, yes.link, question?.handedBack);
    void runs.going.through(application, turn).finally(reopen).catch(runs.options.takeFailed);
  } finally {
    if (!goesOn) reopen();
  }
}
