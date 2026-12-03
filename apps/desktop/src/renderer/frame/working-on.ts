// Which applications the sidebar's Working on holds (DESIGN.md, The frame), as T3 Code's thread
// list holds the threads at work. Claude chose these while the owner was away (PROGRESS,
// Questions 27).
import type { ListedApplication } from "../../shared/applications.ts";
import { atWork } from "../applications/live-record.ts";

/**
 * The ids of the applications the agent works on, in the list's order. One whose posting closed
 * before it was sent is settled, and leaves Working on (DESIGN.md, The Workspace).
 */
export function workingOnIds(rows: readonly ListedApplication[]): string[] {
  return rows
    .filter((row) => atWork(row.status) && row.postingClosedAt === null)
    .map((row) => row.id);
}
