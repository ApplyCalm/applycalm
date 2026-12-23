// How a turn's own tools end it: at a page off the public web, or once the page it works on crashed.
import type { Runs } from "./job-tools.ts";

/** What a stop of a turn, by the person or by its tools, works with. */
export type Stops = Pick<Runs, "working" | "stoppedBy" | "ends" | "driven">;

/**
 * The turn of `application`, which `ended` tells is over, read or opened a page off the public
 * web, so its tools end it (Question 77). A turn over or stopped another way already is left so,
 * and so is one whose tab is the person's, which ends as they took it or the agent handed it over.
 * Gives whether the turn is over, so the agent of one left to go on hears the tab is the person's.
 * The turn awaits the stop in cleanup because this call runs on the server it closes.
 */
export const offTheWeb = (runs: Stops, application: number, ended: AbortSignal): boolean =>
  endedByTools(runs, application, ended, "notPublic");

/** Ends the turn of `application` for the reason `by`, as `offTheWeb` says. */
export function endedByTools(
  runs: Stops,
  application: number,
  ended: AbortSignal,
  by: "notPublic" | "tabCrashed",
): boolean {
  const fiber = runs.working.get(application);
  if (fiber === undefined || ended.aborted || runs.stoppedBy.has(fiber)) return true;
  if (runs.driven.get(application)?.owner.isPersons() === true) return false;
  runs.stoppedBy.set(fiber, by);
  runs.ends.requestStop(fiber);
  return true;
}
