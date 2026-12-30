// How a turn takes over from one at work: an application has one turn at a time, so its own gives way
// first, and with one tab for all another's does too. A turn its provider check stops takes nothing
// over, so the turn at work goes on and the forms the tab holds stay held.
import { agentChoiceOf } from "@applycalm/core/agent-choices";
import { leftToPerson } from "@applycalm/core/delivery";
import { dueTurn } from "@applycalm/core/fit";
import { waitingLine } from "@applycalm/core/waiting-line";
import { sentToLink } from "./job-browser.ts";
import { type NextTurns, noteRefusedTurn } from "./job-next.ts";
import { type ReaderManager, readerManager } from "./job-readers.ts";
import type { Asked } from "./fill-control.ts";
import type { AnyScope, JobRunOptions } from "./job-run.ts";
import {
  cancelledFill,
  type Driven,
  type Runs,
  refresh,
  stopDriving,
  tookControl,
  watchFill,
} from "./job-tools.ts";
import { stoppedFor } from "./job-turn-end.ts";
import { delivers } from "./line-runs.ts";
import {
  agentAfterHandover,
  type HandoverChecks,
  providerStop,
  type RunAgent,
} from "./run-agent.ts";

/**
 * The readers of the applications at work, which tell the page as a tab passes between
 * applications. The tab passes on whether or not the page hears of it, as a turn's start and end
 * need it to.
 */
export function tabReaders(options: JobRunOptions): ReaderManager {
  const changed = (application: number) => refresh(options, application);
  return readerManager(changed, options);
}

/**
 * `next` for what a phone asked for, which its place in the line names. The turns that follow from
 * its first start only while the person allows the phone too, and those of its Try again only while
 * the tab is free.
 */
export const whileAllowed = (
  next: NextTurns,
  { allowed, phone, stands, tabFree }: Partial<Asked>,
): NextTurns => ({
  ...next,
  asks: { ...next.asks, allowed, phone, leavesTab: tabFree !== undefined },
  runIfIdle: (scope) =>
    next.runIfIdle({ ...scope, allowed, tabFree, ...(stands === undefined ? {} : { stands }) }),
});

/**
 * Leaves the person Try again on the computer when a turn a phone asked for may not start any more,
 * as what they chose on the phone, or what its turn before found, is kept. What they asked for at
 * the computer themselves still waits in the line, for their Continue.
 */
export async function noteRefused(runs: Runs, application: number): Promise<void> {
  if (runs.quitting.now || runs.working.has(application)) return;
  const entries = await runs.options.workspace(waitingLine);
  const theirs = entries.some((one) => one.application === application && !one.phone);
  if (!theirs) await runs.options.workspace(noteRefusedTurn(application));
  runs.options.changed(application);
}

/**
 * Whether the pack or email the turn of `scope` makes is still to make. An answer given as the fill
 * ends makes it due for the fill's own next turn and for the answer's, and only one may start.
 */
async function stillToMake(runs: Runs, scope: AnyScope): Promise<boolean> {
  if (!("output" in scope)) return true;
  const { application, output } = scope;
  const atWork = runs.working.get(application);
  if (atWork !== undefined && !runs.stoppedBy.has(atWork)) return false;
  return (await runs.options.workspace(dueTurn(application))) === output.due;
}

/**
 * Whether what is saved leaves the turn of `scope` its work and the tab. A phone's Try again it
 * refuses is noted. One that delivers stops no other turn once another application was sent.
 */
export async function runsLeaveTurn(runs: Runs, scope: AnyScope): Promise<boolean> {
  const { application } = scope;
  if (delivers(scope) && !runs.working.has(application)) {
    if (await runs.options.workspace(leftToPerson(application))) {
      runs.options.changed(application);
      return false;
    }
  }
  if (!(await stillToMake(runs, scope))) return false;
  if ((await scope.stands?.()) !== false) return true;
  if (scope.tabFree !== undefined) await noteRefused(runs, scope.application);
  return false;
}

/** Whether a phone may still start the turn of `scope`, by what is so now and the last `look` at the runs. */
function stillFree({ allowed, stands, tabFree }: AnyScope) {
  let left = true;
  return {
    look: async () => {
      if (tabFree !== undefined) left = (await stands?.()) !== false;
    },
    now: () => left && allowed?.() !== false && tabFree?.() !== false,
  };
}

export async function startAfterHandover<T>(
  runs: Runs,
  scope: AnyScope,
  start: Pick<HandoverChecks, "when" | "claim">,
  begin: (runs: Runs, scope: AnyScope, agent: RunAgent) => Promise<T | undefined>,
) {
  const { application, recipient } = scope;
  const free = stillFree(scope);
  const { workspace, agentOf, changed } = runs.options;
  let watching = "handBack" in scope ? scope.handBack : undefined;
  // A Send it since the turn was asked, or a move from the browser bar while a fill was queued, gave
  // the person the tab. The turn then takes nothing over, so another application's goes on.
  const cancelled = () =>
    !runs.working.has(application) &&
    ("fillSite" in scope ? scope.unsent?.() === false : sentToLink(scope));
  const handover = async () => {
    const off = cancelled();
    // One uninterrupted fill keeps the same buttons, including clicks already on their way.
    if ("sequence" in scope && scope.sequence?.waiting) watching = scope.sequence.waiting.driven;
    const stopping = stopPrevious(runs, scope, watching, off);
    if ("sequence" in scope && scope.sequence) delete scope.sequence.waiting;
    // An answer or retry can start a fill while another application is still stopping.
    if ("fillSite" in scope && !runs.working.has(application)) {
      try {
        watching ??= off ? cancelledFill(runs, application) : watchFill(runs, application);
      } catch (error) {
        await stopping.catch(runs.options.cleanupFailed);
        throw error;
      }
      watching.run = "starting";
      // It ends as Take control ends a fill still starting, before its harness has the task
      // (Next 335 and 103).
      if (off) void tookControl(runs, application, watching).catch(runs.options.takeFailed);
    }
    await stopping;
    // The turn that made way can have left the person its form or page since the runs were read.
    await free.look();
  };
  const claim = () => {
    if (!cancelled()) start.claim?.();
  };
  try {
    const read = async () => agentOf((await workspace(agentChoiceOf(application))) ?? scope.chosen);
    // A turn of this application still at work gives way first, as the new run replaces it, and
    // launchTurn checks the provider then. So does a read that fails with no stop to name: launchTurn
    // reads again, ends the run and lets the failure rise.
    const stops = async (agent: RunAgent) =>
      runs.working.has(application)
        ? undefined
        : providerStop(agent, scope.unsaved).catch(() => undefined);
    const chosen = await agentAfterHandover(recipient, read, handover, {
      ...start,
      allowed: free.now,
      claim,
      stops,
    });
    if (!chosen && !free.now()) await noteRefused(runs, application);
    if (!chosen || runs.quitting.now) return undefined;
    const handBack = watching ? { handBack: watching } : {};
    const unsaved = chosen.stop ? { unsaved: chosen.stop } : {};
    const begun = await begin(runs, { ...scope, ...handBack, ...unsaved }, chosen.agent);
    // Once a run exists, finish owns its cleanup.
    if (begun !== undefined) watching = undefined;
    return begun;
  } finally {
    if (watching && typeof watching.run !== "number" && runs.driven.get(application) === watching) {
      stopDriving(runs, application, watching);
      changed(application);
    }
  }
}

/**
 * The turn at work of the same application gives way to that of `scope`, but to a `cancelled` one
 * only its own watch does. Another application's gives way only where all share one tab.
 */
export async function stopPrevious(
  runs: Runs,
  { application: next, tabFree }: Pick<AnyScope, "application" | "tabFree">,
  handBack?: Driven,
  cancelled = false,
): Promise<void> {
  const { working, options } = runs;
  const apart = options.kept !== undefined;
  // A queued Hand back may still be waiting for a document. It has no fiber to interrupt.
  for (const [application, driven] of runs.driven) {
    if (driven === handBack || working.has(application)) continue;
    if ((cancelled || apart) && application !== next) continue;
    stopDriving(runs, application, driven);
    refresh(runs.options, application);
  }
  if (cancelled) return;
  // Another's turn gives way to this one for the tab they share, and says why.
  const others = apart ? [] : [...working].filter(([application]) => application !== next);
  for (const [id, fiber] of others) {
    runs.stoppedBy.set(fiber, stoppedFor(runs.stoppedBy.get(fiber), "otherApplication"));
    // A phone's turn starts only while the person leaves the tab alone, which this watch still tells.
    if (tabFree === undefined) runs.driven.get(id)?.owner.toPerson();
    refresh(runs.options, id);
  }
  const own = working.get(next);
  const ending = [...others.map(([, fiber]) => fiber), ...(own === undefined ? [] : [own])];
  await Promise.all(ending.map((fiber) => runs.ends.stopForHandover(fiber)));
}
