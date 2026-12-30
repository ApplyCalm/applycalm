import { rm } from "node:fs/promises";
import { dropForms } from "@applycalm/browser-engine/held";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { stopChildRuns } from "@applycalm/core/helpers";
import { giveBackMessages } from "@applycalm/core/messages";
import { pauseQuestions } from "@applycalm/core/questions";
import { endRun } from "@applycalm/core/runs";
import type { ManagedHelperRunner } from "./job-helpers.ts";
import type { AnyScope, JobRunOptions } from "./job-run.ts";
import {
  activityOf,
  cancelWaiting,
  type Driven,
  type Made,
  refresh,
  type Runs,
  stopDriving,
} from "./job-tools.ts";
import { type ClosedOn, stopNote, stoppedFor } from "./job-turn-end.ts";
import type { OneAtATime } from "./one-at-a-time.ts";
import { leavesTabs, type OnTabs } from "./tab-driver.ts";
import { cleanup, type Step, type TurnFiber } from "./turn-ends.ts";
import { allOver } from "./under-way.ts";
import { leavesUntold } from "./untold-turns.ts";

/** Keep listening for input while the app checks whether an answer starts another fill. */
export interface FillSequence {
  waiting?: { readonly driven: Driven; readonly release: () => void };
  afterHold?: () => boolean;
}

export function savingFill(runs: Runs, application: number, fiber: TurnFiber, driven?: Driven) {
  if (!driven || runs.working.get(application) !== fiber) return;
  // The tools are closed to new calls. Keep listening without claiming any more forms.
  driven.run = "saving";
  if (runs.stoppedBy.has(fiber)) driven.owner.toPerson();
}

/**
 * Whose tab the turn of `scope` had if the app quits now, and nothing while it goes on. A form the
 * person took, or one held on its line, is theirs to go on with after the next start (resume.ts).
 */
export function closedOn(runs: Runs, scope: AnyScope): ClosedOn | undefined {
  if (!runs.quitting.now) return undefined;
  const owner = runs.control.get(scope.application)?.owner;
  return "fillSite" in scope && owner !== undefined && owner !== "agent" ? "person" : "agent";
}

/** Ends every turn as the app quits, as `JobRuns.quit` says. */
export async function quitRuns(runs: Runs, starting: OneAtATime): Promise<void> {
  runs.quitting.now = true;
  // A turn that was starting is at work once the queue is idle, and is stopped with the rest.
  await starting.idle();
  for (const [id, driven] of runs.driven) stopDriving(runs, id, driven);
  try {
    const turns = [...runs.working.values()].map((fiber) => runs.ends.stop(fiber, "alone"));
    await Promise.all([...turns, runs.beside.stop(), runs.side.stop()]);
  } finally {
    // Even if a tool server fails to close, each turn must save its end and remove its folder.
    await allOver(runs.quitting.turns);
  }
}

export async function releaseTurn(
  runs: Runs,
  scope: AnyScope,
  begun: { readonly fiber: TurnFiber; readonly made: Pick<Made, "owner">; readonly run: number },
  completed: boolean,
) {
  const { fiber } = begun;
  const driven = begun.made.owner;
  const { application } = scope;
  const current = runs.working.get(application) === fiber;
  if (current) runs.working.delete(application);
  const sequence = "sequence" in scope && scope.sequence;
  if (sequence) delete sequence.afterHold;
  const reason = runs.stoppedBy.get(fiber);
  const control = runs.control.get(application);
  if (!current || !completed || !sequence || !driven || driven.owner.isPersons() || reason) {
    stopDriving(runs, application, driven);
    if (current && driven && (control?.owner === "person" || control?.owner === "posted"))
      await runs.options.workspace(pauseQuestions(application, begun.run));
    if (sequence && control?.owner === "held") {
      sequence.afterHold = control.answer ?? (() => false);
      if (current && !sequence.afterHold())
        await runs.options.workspace(pauseQuestions(application, begun.run, "held"));
    }
    // Stop can arrive during the end write. A fill has Hand back. Other follow-ups need Try again.
    if (
      completed &&
      !driven &&
      !("keepTailoring" in scope) &&
      (reason === "byPerson" ||
        reason === "forced" ||
        reason === "sentForm" ||
        reason === "otherApplication")
    )
      await runs.options.workspace(endRun(begun.run, "ended", stopNote(reason)));
    return;
  }
  // Keep the old button and input listeners until the next fill starts or no answer is due.
  driven.run = "continuing";
  sequence.waiting = {
    driven,
    release: () => {
      if (runs.driven.get(application) === driven) stopDriving(runs, application, driven);
      // A late Stop may have removed the watch before its notification failed.
      refresh(runs.options, application);
    },
  };
}

/** Tells whether a turn of an application is at work or about to be, or of any without one. */
export const workingIn =
  (runs: Runs) =>
  (application?: number): boolean =>
    application === undefined
      ? runs.working.size > 0 || [...runs.driven.keys()].some((id) => activityOf(runs, id).working)
      : activityOf(runs, application).working;

/**
 * Whether no turn is at work that one the app starts by itself would take over from: one of its own
 * application, or any where all share one tab. The previous fill may still be watching the tab. A
 * different watch always wins.
 */
export function idleFor(runs: Runs, scope: AnyScope): boolean {
  const working = workingIn(runs);
  const alone = runs.options.kept === undefined;
  const waiting = "sequence" in scope && scope.sequence?.waiting;
  if (!waiting) {
    const afterHold = "sequence" in scope && scope.sequence?.afterHold;
    return !working(alone ? undefined : scope.application) && (!afterHold || afterHold());
  }
  return (
    (alone
      ? runs.working.size === 0 && runs.driven.size === 1
      : !runs.working.has(scope.application)) &&
    runs.driven.get(scope.application) === waiting.driven &&
    !waiting.driven.owner.isPersons()
  );
}

/** What a press on Stop is besides one on the page: its Force stop, or a phone's Stop. */
export type PressedStop = "forced" | "onPhone";

/** The person's Stop, which ends the turn at work and every helper of the application, theirs too. */
export async function stopByPerson(runs: Runs, application: number, how?: PressedStop) {
  const fiber = runs.working.get(application);
  // A Force stop pressed as the turn let go is only the Stop it had.
  const early = how === "forced" && !(fiber && runs.ends.ignoresStop(fiber));
  const by = early ? "byPerson" : (how ?? "byPerson");
  // Both hear of it at once, so neither waits for the other's end.
  await Promise.all([stopTheTurn(runs, application, by), runs.beside.stop(application)]);
}

async function stopTheTurn(runs: Runs, application: number, by: "byPerson" | PressedStop) {
  const driven = runs.driven.get(application);
  const had = runs.control.get(application);
  const stopped = had?.owner !== "person" || had.stopped === true;
  if (driven) runs.control.set(application, { owner: "person", stopped });
  if (!driven || runs.working.has(application)) {
    if (driven?.run === "saving") {
      cancelWaiting(runs, application, (id) => refresh(runs.options, id));
    }
    return stopTurn(runs, application, by);
  }
  driven.stopped = "byPerson";
  driven.owner.toPerson();
  if (driven.run === "waiting" || driven.run === "continuing")
    stopDriving(runs, application, driven);
  await cleanup([
    () => (driven.run === "continuing" ? driven.pause?.() : undefined),
    () => runs.options.changed(application),
  ]);
}

/** Ends the `helpers` of a turn of `application`, which can then ask no more, and lets them go. */
export async function endHelpers(
  runs: Pick<Runs, "helpers">,
  application: number,
  helpers: ManagedHelperRunner | undefined,
): Promise<void> {
  await helpers?.stop();
  // A newer turn's helpers may stand in their place by now.
  if (runs.helpers.get(application) === helpers) runs.helpers.delete(application);
}

// The pending fill refreshes the page when it releases the tab.
export function lastSteps(
  runs: OnTabs & Pick<Runs, "options" | "ownSetups" | "quitting" | "untold">,
  scope: AnyScope,
  run: number,
  made: Pick<Made, "cwd" | "heard" | "untold">,
): Step[] {
  const { options, ownSetups, quitting } = runs;
  return [
    // A start can fail before its launch, which leaves this otherwise.
    () => leavesUntold(runs, scope.application, made),
    () => leavesTabs(runs, scope.application),
    // An agent that never heard its task read nothing, so what its run took is queued again. The
    // steps are listed before the turn ends, so this looks once it is over.
    () =>
      made.heard === true
        ? undefined
        : options.workspace(giveBackMessages(run)).catch(options.cleanupFailed),
    // The parent may already have a confirmed CV choice. Keep its follow-up due.
    () =>
      options
        .workspace(stopChildRuns(run, quitting.now ? "appClosed" : "stopped"))
        .catch(options.cleanupFailed),
    () =>
      made.cwd === undefined
        ? undefined
        : rm(made.cwd, { recursive: true, force: true }).catch(options.cleanupFailed),
    () => {
      ownSetups.delete(run);
    },
    () => {
      if ("sequence" in scope && scope.sequence?.waiting) return;
      refresh(options, scope.application);
    },
  ];
}

type Stopping = Pick<Runs, "working" | "stoppedBy" | "ends">;

/** Ends the turn of `application` at work, kept as stopped `by` the person or the posting watch. */
export async function stopTurn(
  runs: Stopping,
  application: number,
  by: "postingClosed" | "byPerson" | PressedStop | "move" | "siteTakenBack",
): Promise<void> {
  const fiber = runs.working.get(application);
  if (fiber === undefined) return;
  const kept = by === "move" || by === "onPhone" || by === "siteTakenBack" ? "byPerson" : by;
  runs.stoppedBy.set(fiber, stoppedFor(runs.stoppedBy.get(fiber), kept));
  if (by === "move") return runs.ends.stopForHandover(fiber);
  if (by === "forced") return runs.ends.force(fiber);
  await runs.ends.stop(fiber, by === "byPerson" ? undefined : "alone");
}

/** The tab is `application`'s no more, nor goes back to it after another turn's failed start. */
export function forgetTab(readers: Runs["readers"], application: number): void {
  tabOwners.leaveOwner(application);
  readers.forget(application);
}

/** Ends the turn of `application`, whose posting closed, as `JobRuns.settle` says. */
export async function settleClosed(
  runs: Stopping & Pick<Runs, "readers"> & { readonly options: Pick<JobRunOptions, "heldForms"> },
  starting: OneAtATime,
  application: number,
): Promise<void> {
  // Another start may itself be waiting for the current turn to save its stop reason.
  const current = runs.working.get(application);
  const idle = starting.idle();
  const stop = () => stopTurn(runs, application, "postingClosed");
  await cleanup([
    stop,
    () => idle,
    () => (runs.working.get(application) !== current ? stop() : undefined),
    () => dropForms(runs.options.heldForms(application)),
    () => forgetTab(runs.readers, application),
    // A status the person gives a closed job later brings it no tab back.
    () => tabOwners.forgetOwner(application),
  ]);
}

/** The person's move of `application` out of work, as `JobRuns.leaveWork` says. */
export async function leaveWork(
  runs: Runs,
  application: number,
  move: () => Promise<unknown>,
  latest: () => boolean,
): Promise<boolean> {
  if (!latest()) return false;
  cancelWaiting(runs, application, (id) => refresh(runs.options, id));
  await stopTurn(runs, application, "move");
  if (!latest()) return false;
  // Out of work, as after a closed posting, no form held is the person's to send (§4.4). A move
  // from one status out of work to another, or one that fails, drops none.
  const leaving = AT_WORK.includes(await runs.options.workspace(statusOf(application)));
  if (!latest()) return false;
  const moved = await move();
  if (leaving && moved !== "stays") {
    dropForms(runs.options.heldForms(application));
    forgetTab(runs.readers, application);
  }
  return true;
}
