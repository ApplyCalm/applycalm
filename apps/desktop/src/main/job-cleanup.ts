import { rm } from "node:fs/promises";
import { dropForms } from "@applycalm/browser-engine/held";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { stopChildRuns } from "@applycalm/core/helpers";
import type { JobRunOptions } from "./job-run.ts";
import { cancelWaiting, type Runs } from "./job-tools.ts";
import { stoppedFor } from "./job-turn-end.ts";
import type { OneAtATime } from "./one-at-a-time.ts";
import { turnFailure } from "./turn-ends.ts";

type Step = () => Promise<unknown> | void;

// A failed step cannot skip the rest. Preserve a single error's identity for the error log.
export function cleanup(steps: readonly Step[], error: unknown): Promise<never>;
export function cleanup(steps: readonly Step[]): Promise<void>;
export async function cleanup(steps: readonly Step[], ...failures: unknown[]): Promise<void> {
  for (const step of steps) {
    try {
      const pending = step();
      if (pending !== undefined) await pending;
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length) throw turnFailure(failures);
}

// Sweep child rows after the helpers stop. Tell the page only after removing the folder.
export function lastSteps(
  options: JobRunOptions,
  application: number,
  run: number,
  cwd?: string,
): Step[] {
  return [
    // The parent may already have a confirmed CV choice. Keep its follow-up due.
    () => options.workspace(stopChildRuns(run)).catch(options.cleanupFailed),
    () => (cwd === undefined ? undefined : rm(cwd, { recursive: true, force: true })),
    () => options.changed(application),
  ];
}

type Stopping = Pick<Runs, "working" | "stoppedBy" | "ends">;

/** Ends the turn of `application` at work, kept as stopped `by` the person or the posting watch. */
export async function stopTurn(
  runs: Stopping,
  application: number,
  by: "postingClosed" | "byPerson" | "move",
): Promise<void> {
  const fiber = runs.working.get(application);
  if (fiber === undefined) return;
  runs.stoppedBy.set(fiber, stoppedFor(runs.stoppedBy.get(fiber), by === "move" ? "byPerson" : by));
  if (by === "move") return runs.ends.stopForHandover(fiber);
  await runs.ends.stop(fiber);
}

/** Ends the turn of `application`, whose posting closed, as `JobRuns.settle` says. */
export async function settleClosed(
  runs: Stopping,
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
    () => dropForms(tabOwners.tabsOfOwner(application)),
    () => tabOwners.forgetOwner(application),
  ]);
}

/** The person's move of `application` out of work, as `JobRuns.leaveWork` says. */
export async function leaveWork(
  runs: Runs,
  application: number,
  move: () => Promise<void>,
  latest: () => boolean,
): Promise<boolean> {
  if (!latest()) return false;
  cancelWaiting(runs, application);
  await stopTurn(runs, application, "move");
  if (!latest()) return false;
  // Out of work, as after a closed posting, no form held is the person's to send (§4.4). A move
  // from one status out of work to another, or one that fails, drops none.
  const leaving = AT_WORK.includes(await runs.options.workspace(statusOf(application)));
  if (!latest()) return false;
  await move();
  if (leaving) {
    dropForms(tabOwners.tabsOfOwner(application));
    tabOwners.forgetOwner(application);
  }
  return true;
}
