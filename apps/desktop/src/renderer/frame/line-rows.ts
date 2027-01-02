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
  /**
   * For the next to start, the application at work, and for one that waits for its website, the one
   * at work there, once that one has a name.
   */
  readonly after?: string;
  /** Its place in the line, for those behind the next to start. */
  readonly place?: number;
  /** Whether it is the next to start, beside others at work that `after` cannot name. */
  readonly next?: true;
  /**
   * What a press starts it with: at once, or first in the line. One whose website is in use only
   * goes to the front, as others pass it there. None where neither helps.
   */
  readonly starts?: "now" | "next" | "front";
  /** Where one place up or down puts it, or undefined at that end. */
  readonly up: ReturnType<typeof movedBefore>;
  readonly down: ReturnType<typeof movedBefore>;
}

/** What the frame knows of the applications: those it lists, and the names of the ones not read. */
export interface LineJobs {
  readonly jobs: readonly (Pick<Listed, "id" | "role" | "company"> &
    Partial<Pick<Listed, "status">>)[];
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
const aloneAtWork = ({ running }: Pick<Line, "running">): string | undefined =>
  running.length === 1 ? running[0] : undefined;

/**
 * The application `running` by its name, for `application`, which starts after it: the company, or
 * else the role or the link of an unread job, as where both are at one company.
 */
function runningName(
  running: string | undefined,
  { jobs, unread }: LineJobs,
  application: string,
): string | undefined {
  const job = jobs.find(({ id }) => id === running);
  if (job === undefined) return undefined;
  const same = jobs.some((one) => one.id === application && one.company === job.company);
  if (job.company !== "" && !same) return job.company;
  return unread.has(job.id) ? unread.get(job.id) : job.role;
}

/** `jobs`, with what each goes by that the agent has not read yet, which tells two apart. */
export const byLink = <A extends Pick<Listed, "id" | "role">>(
  jobs: readonly A[],
  unread: LineJobs["unread"] = new Map(),
): A[] => jobs.map((one) => ({ ...one, role: unread.get(one.id) ?? one.role }));

/**
 * The applications whose open pages leave no room for one more, those ready to submit first, as one
 * press is all they need. Each goes by its company, with its role beside it where two of them share
 * one, or by its role or link where it has none.
 */
export function holdersOf(
  { holders = [] }: Pick<WaitingLine, "holders">,
  { jobs, unread }: LineJobs,
): { readonly id: string; readonly name: string; readonly role?: string }[] {
  const held = holders.flatMap((id) => jobs.find((job) => job.id === id) ?? []);
  const later = (job: LineJobs["jobs"][number]) => (job.status === "ready" ? 0 : 1);
  return held
    .toSorted((one, other) => later(one) - later(other))
    .map(({ id, role, company }) => {
      const link = unread.get(id);
      if (link !== undefined || company === "") return { id, name: link ?? role };
      const alone = held.every((other) => other.id === id || other.company !== company);
      return alone ? { id, name: company } : { id, name: company, role };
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

/**
 * What a press on the entry `at` its place starts it with. The first in the line stays there, so a
 * press on it does something only where it does not start by itself.
 */
function startOf(
  { why, room, first, rests }: Pick<LineEntry, "why" | "room" | "first" | "rests">,
  at: number,
): Pick<LineRow, "starts"> {
  // A start with nobody signed in only ends there, and takes it out of the line for good.
  if (!room || (rests !== undefined && "signedOut" in rests)) return {};
  if (first === undefined) return { starts: "now" };
  if (at === 0 && why !== "restart" && !rests) return {};
  return { starts: why === "site" ? "front" : "next" };
}

export function lineRows(line: Line, known: LineJobs): LineRow[] {
  const ids = line.entries.map(({ application }) => ({ id: application }));
  // An entry kept from before a restart starts nothing until the person asks, and one whose website
  // is in use lets the others pass.
  const next = line.entries.find(
    ({ why, rests }) => why !== "restart" && why !== "site" && !rests,
  )?.application;
  return line.entries.map((entry, at) => {
    const { application: id, why, room, rests, beside } = entry;
    const awaited = id === next && why === "turn" ? aloneAtWork(line) : beside;
    const after = runningName(awaited, known, id);
    return {
      id,
      role: known.unread.get(id) ?? known.jobs.find((job) => job.id === id)?.role ?? "",
      why,
      room,
      ...(after === undefined ? {} : { after }),
      ...(id === next && why === "turn" && after === undefined && line.running.length > 0
        ? { next: true as const }
        : {}),
      ...(rests === undefined ? {} : { rests }),
      ...(id !== next && why === "turn" && !rests ? { place: at + 1 } : {}),
      ...startOf(entry, at),
      up: movedBefore(ids, id, "up"),
      down: movedBefore(ids, id, "down"),
    };
  });
}

interface RestingAccount {
  readonly id: string;
  readonly rests: LineRest;
  /** Whether a press starts it at once, whatever is known of its account. */
  readonly startsNow: boolean;
}

/** The first application that waits for each account, with what it waits for there. */
export function restingAccounts({ entries }: Pick<Line, "entries">): RestingAccount[] {
  const found: RestingAccount[] = [];
  for (const { application: id, room, rests, first } of entries)
    if (rests && room && !found.some((one) => sameLimit(one.rests.agent, rests.agent)))
      found.push({ id, rests, startsNow: first === undefined });
  return found;
}
