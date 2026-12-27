// The rows of the waiting line: what each application waits for, and where a step takes it.
import type { ListedApplication } from "../../shared/applications.ts";
import type { ThreadState } from "../../shared/threads.ts";
import type { LineEntry, WaitingLine } from "../../shared/waiting-line.ts";
import type { Listed } from "../preview/model.ts";
import { movedBefore } from "./search-groups.ts";

export interface LineRow extends Pick<LineEntry, "why" | "room"> {
  readonly id: string;
  readonly role: string;
  /** For the next to start, the application at work, once that one has a name. */
  readonly after?: string;
  /** Its place in the line, for those behind the next to start. */
  readonly place?: number;
  /** Where one place up or down puts it, or undefined at that end. */
  readonly up: ReturnType<typeof movedBefore>;
  readonly down: ReturnType<typeof movedBefore>;
}

/** What the frame knows of the applications: those it lists, and the links of the ones not read. */
export interface LineJobs {
  readonly jobs: readonly Pick<Listed, "id" | "role" | "company">[];
  readonly unread: ReadonlyMap<string, string | undefined>;
}

/**
 * The job link of each application whose job the agent has not read yet, without its scheme. One
 * the person renamed goes by their name instead.
 */
export const unreadJobs = (
  rows: readonly Pick<ListedApplication, "id" | "role" | "sourceUrl">[],
  threads: readonly Pick<ThreadState, "applicationId" | "name">[],
): Map<string, string | undefined> => {
  const renamed = new Set(
    threads.flatMap(({ applicationId, name }) => (name === null ? [] : [applicationId])),
  );
  return new Map(
    rows.flatMap(({ id, role, sourceUrl }) =>
      role === null && !renamed.has(id)
        ? [[id, sourceUrl?.replace(/^https?:\/\/(www\.)?|#.*$/g, "")]]
        : [],
    ),
  );
};

type Line = Pick<WaitingLine, "running" | "entries">;

/**
 * The application at work by its name, for `application`, which starts after it or stops it: the
 * company, or else the role or the link of an unread job, as where both are at one company.
 */
export function runningName(
  { running }: Line,
  { jobs, unread }: LineJobs,
  application: string,
): string | undefined {
  const job = jobs.find(({ id }) => id === running);
  if (running === null || job === undefined) return undefined;
  const { company } = job;
  const same = jobs.some((one) => one.id === application && one.company === company);
  if (company !== "" && !same) return company;
  return unread.has(running) ? unread.get(running) : job.role;
}

/** `jobs`, with the link of each the agent has not read yet as its name, which tells two apart. */
export const byLink = <A extends Pick<Listed, "id" | "role">>(
  jobs: readonly A[],
  unread: LineJobs["unread"] = new Map(),
): A[] => jobs.map((one) => ({ ...one, role: unread.get(one.id) ?? one.role }));

/**
 * The applications Working on lists: all but those in the line, which has a row for each.
 */
export function workingRows<A extends Pick<Listed, "id" | "role">>(
  workingOn: readonly A[],
  line: Pick<Line, "entries"> | undefined,
  unread?: LineJobs["unread"],
): A[] {
  const waits = new Set(line?.entries.map(({ application }) => application));
  return byLink(
    workingOn.filter(({ id }) => !waits.has(id)),
    unread,
  );
}

export function lineRows(line: Line, known: LineJobs): LineRow[] {
  const ids = line.entries.map(({ application }) => ({ id: application }));
  // An entry kept from before a restart starts nothing until the person asks.
  const next = line.entries.find(({ why }) => why !== "restart")?.application;
  return line.entries.map(({ application: id, why, room }, at) => {
    const after = id === next && why === "turn" ? runningName(line, known, id) : undefined;
    return {
      id,
      role: known.unread.get(id) ?? known.jobs.find((job) => job.id === id)?.role ?? "",
      why,
      room,
      ...(after === undefined ? {} : { after }),
      ...(id !== next && why === "turn" ? { place: at + 1 } : {}),
      up: movedBefore(ids, id, "up"),
      down: movedBefore(ids, id, "down"),
    };
  });
}
