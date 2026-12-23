// The rows of the waiting line: what each application waits for, and where a step takes it.
import type { ListedApplication } from "../../shared/applications.ts";
import type { ThreadState } from "../../shared/threads.ts";
import type { LineEntry, WaitingLine } from "../../shared/waiting-line.ts";
import type { Listed } from "../preview/model.ts";
import { movedBefore } from "./search-groups.ts";

export interface LineRow extends Pick<LineEntry, "why" | "room"> {
  readonly id: string;
  readonly role: string;
  /** The application it starts after. Left out when it starts next or that one has no name yet. */
  readonly after?: string;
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

/** What another application waits for by name: a company, a role or the link of an unread job. */
const nameOf = ({ jobs, unread }: LineJobs, id: string | null): string | undefined => {
  const job = jobs.find((one) => one.id === id);
  if (id === null || job === undefined) return undefined;
  return job.company || (unread.has(id) ? unread.get(id) : job.role);
};

/** The application at work by its name, which a start now stops. */
export const runningName = (line: WaitingLine, known: LineJobs): string | undefined =>
  nameOf(known, line.running);

export function lineRows(line: WaitingLine, known: LineJobs): LineRow[] {
  const ids = line.entries.map(({ application }) => ({ id: application }));
  // An entry kept from before a restart starts nothing until the person asks, so none waits for it.
  let before = line.running;
  return line.entries.map(({ application: id, why, room }) => {
    const after = why === "turn" ? nameOf(known, before) : undefined;
    if (why !== "restart") before = id;
    return {
      id,
      // Until the agent reads the job, its link tells it from the others.
      role: known.unread.get(id) ?? known.jobs.find((job) => job.id === id)?.role ?? "",
      why,
      room,
      ...(after === undefined ? {} : { after }),
      up: movedBefore(ids, id, "up"),
      down: movedBefore(ids, id, "down"),
    };
  });
}
