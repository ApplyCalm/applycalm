// Which applications the sidebar's Working on holds (DESIGN.md, The frame), as T3 Code's thread
// list holds the threads at work. Claude chose these while the owner was away (PROGRESS,
// Questions 27).
import type { ListedApplication } from "../../shared/applications.ts";
import { atWork } from "../applications/live-record.ts";

export function commandOrder<A extends { readonly id: string; readonly changed: Date }>(
  jobs: readonly A[],
  opened: readonly A[] = [],
) {
  // An update to a job must not move a numbered choice under the person's fingers.
  const rank = new Map(opened.map((job, index) => [job.id, index]));
  return jobs.toSorted(
    (a, b) =>
      (rank.get(a.id) ?? opened.length) - (rank.get(b.id) ?? opened.length) ||
      b.changed.getTime() - a.changed.getTime(),
  );
}

/**
 * The applications the agent works on, in the list's order: those at work, and those at rest in
 * Settled. One whose posting closed before it was sent is settled too, and leaves Working on
 * (DESIGN.md, The Workspace).
 */
export function workingOnRows(
  rows: readonly ListedApplication[],
  settledIds: ReadonlySet<string> = new Set(),
): { readonly working: ListedApplication[]; readonly settled: ListedApplication[] } {
  const live = rows.filter((row) => atWork(row.status));
  const rests = (row: ListedApplication) => row.postingClosedAt !== null || settledIds.has(row.id);
  return { working: live.filter((row) => !rests(row)), settled: live.filter(rests) };
}
