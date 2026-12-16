// The live Applications page's rows and records, as the list and the record draw them (DESIGN.md,
// A row of the Applications list, The record of an application; PROGRESS, Questions 16).
import type { ListedApplication, Status } from "../../shared/applications.ts";
import type { KeptRecord } from "../../shared/record.ts";
import type { Kept, Listed, RecordEvent } from "../preview/model.ts";
import { closedBeforeApplying } from "./closed-posting.ts";

/** The statuses of an application the agent works on, which open the Workspace. */
const AT_WORK: readonly Status[] = ["inProgress", "needsYou", "ready"];

/** Whether an application in `status` is one the agent works on. */
export const atWork = (status: Status): boolean => AT_WORK.includes(status);

/** The statuses of an application done with, as T3 Code's Settled shelf (sidebar-navigation §4). */
const SETTLED: readonly Status[] = ["applied", "interview", "offer", "archived"];

/** Whether an application is done with, or its posting closed before it was sent, as a settled
 * thread is in T3 Code, which its search greys (Question 117). */
export const settled = (application: Listed): boolean =>
  SETTLED.includes(application.status) || closedBeforeApplying(application);

/** A row as the list draws it. A job not read yet goes by `untitled` until it is. */
export function listedOf(row: ListedApplication, untitled: string): Listed {
  return {
    id: row.id,
    role: row.role ?? untitled,
    company: row.company ?? "",
    ...(row.location === null ? {} : { location: row.location }),
    ...(row.route === null ? {} : { route: row.route }),
    status: row.status,
    changed: new Date(row.changedAt),
    ...(row.postingClosedAt === null ? {} : { postingClosed: new Date(row.postingClosedAt) }),
  };
}

/** Where a row opens: an application the agent works on in the Workspace, any other its record. */
export const hrefOf = (application: Listed): string =>
  `#${atWork(application.status) ? "workspace" : "applications"}/${application.id}`;

/** What happened to the application: the job saved, then each status the person chose. */
function eventsOf(record: KeptRecord): RecordEvent[] {
  const moves = record.moves.map(({ status, at }): RecordEvent =>
    status === "applied"
      ? { kind: "applied", at: new Date(at) }
      : { kind: "moved", at: new Date(at), to: status },
  );
  return [{ kind: "saved", at: new Date(record.savedAt) }, ...moves];
}

/** The record as the page draws it, with `untitled` for a job not read yet. */
export function keptOf(record: KeptRecord, untitled: string): Kept {
  const { site, cv, job } = record;
  return {
    ...listedOf(record.application, untitled),
    ...(site === null ? {} : { site }),
    siteConfirmed: site !== null,
    // A job is tailored once, so the CV sent is the first version made for it (Questions 13).
    ...(cv === null ? {} : { cv: { from: cv.id, name: cv.name, version: 1, file: cv.file } }),
    answers: record.answers,
    ...(job === null ? {} : { job }),
    events: eventsOf(record),
  };
}
