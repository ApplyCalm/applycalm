// The rows of the waiting line: what each application waits for, and where a step takes it.
import type { ListedApplication } from "../../shared/applications.ts";
import type { ThreadState } from "../../shared/threads.ts";
import { sameLimit } from "../../shared/limits.ts";
import type { LineEntry, LineRest, WaitingLine } from "../../shared/waiting-line.ts";
import type { Listed } from "../preview/model.ts";
import { movedBefore } from "./search-groups.ts";

export interface LineRow extends Pick<LineEntry, "why" | "room" | "rests"> {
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

/** What the frame knows of the applications: those it lists, and the names of the ones not read. */
export interface LineJobs {
  readonly jobs: readonly Pick<Listed, "id" | "role" | "company">[];
  readonly unread: ReadonlyMap<string, string | undefined>;
}

/**
 * What each application goes by whose job the agent has not read yet: the name the person gave it,
 * or else its job link without the scheme.
 */
export const unreadJobs = (
  rows: readonly Pick<ListedApplication, "id" | "role" | "sourceUrl">[],
  threads: readonly Pick<ThreadState, "applicationId" | "name">[],
): Map<string, string | undefined> => {
  const names = new Map(threads.map(({ applicationId, name }) => [applicationId, name]));
  return new Map(
    rows.flatMap(({ id, role, sourceUrl }) =>
      role === null
        ? [[id, names.get(id) ?? sourceUrl?.replace(/^https?:\/\/(www\.)?|#.*$/g, "")]]
        : [],
    ),
  );
};

type Line = Pick<WaitingLine, "running" | "entries">;

/** The one at work, or nothing beside several, as nobody knows which of them is over first. */
export const aloneAtWork = ({ running }: Pick<Line, "running">): string | undefined =>
  running.length === 1 ? running[0] : undefined;

/**
 * The application at work by its name, for `application`, which starts after it or stops it: the
 * company, or else the role or the link of an unread job, as where both are at one company. Beside
 * several it names none.
 */
export function runningName(
  line: Line,
  { jobs, unread }: LineJobs,
  application: string,
): string | undefined {
  const running = aloneAtWork(line);
  const job = jobs.find(({ id }) => id === running);
  if (running === undefined || job === undefined) return undefined;
  const { company } = job;
  const same = jobs.some((one) => one.id === application && one.company === company);
  if (company !== "" && !same) return company;
  return unread.has(running) ? unread.get(running) : job.role;
}

/** `jobs`, with what each goes by that the agent has not read yet, which tells two apart. */
export const byLink = <A extends Pick<Listed, "id" | "role">>(
  jobs: readonly A[],
  unread: LineJobs["unread"] = new Map(),
): A[] => jobs.map((one) => ({ ...one, role: unread.get(one.id) ?? one.role }));

/**
 * The applications whose open pages leave no room for one more, by the name of each: its company,
 * or its role or link where two of them share one or it has none.
 */
export function holdersOf(
  { holders = [] }: Pick<WaitingLine, "holders">,
  { jobs, unread }: LineJobs,
): { readonly id: string; readonly name: string }[] {
  const held = holders.flatMap((id) => jobs.find((job) => job.id === id) ?? []);
  return held.map(({ id, role, company }) => {
    const alone = held.every((other) => other.id === id || other.company !== company);
    return { id, name: company !== "" && alone ? company : (unread.get(id) ?? role) };
  });
}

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
  const next = line.entries.find(({ why, rests }) => why !== "restart" && !rests)?.application;
  return line.entries.map(({ application: id, why, room, rests }, at) => {
    const after = id === next && why === "turn" ? runningName(line, known, id) : undefined;
    return {
      id,
      role: known.unread.get(id) ?? known.jobs.find((job) => job.id === id)?.role ?? "",
      why,
      room,
      ...(after === undefined ? {} : { after }),
      ...(rests === undefined ? {} : { rests }),
      ...(id !== next && why === "turn" && !rests ? { place: at + 1 } : {}),
      up: movedBefore(ids, id, "up"),
      down: movedBefore(ids, id, "down"),
    };
  });
}

/** The first application that waits for each account at its usage limit, with that limit. */
export function restingAccounts({
  entries,
}: Pick<Line, "entries">): { readonly id: string; readonly rests: LineRest }[] {
  const found: { readonly id: string; readonly rests: LineRest }[] = [];
  for (const { application: id, room, rests } of entries)
    if (rests && room && !found.some((one) => sameLimit(one.rests.agent, rests.agent)))
      found.push({ id, rests });
  return found;
}
