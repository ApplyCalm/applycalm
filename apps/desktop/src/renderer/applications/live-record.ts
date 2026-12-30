// The live Applications page's rows and records, as the list and the record draw them (DESIGN.md,
// A row of the Applications list, The record of an application; PROGRESS, Questions 16).
import type { ListedApplication, Status } from "../../shared/applications.ts";
import type { KeptRecord } from "../../shared/record.ts";
import type { ThreadState } from "../../shared/threads.ts";
import type { WaitingLine } from "../../shared/waiting-line.ts";
import { namedCvFile } from "../cv-file.ts";
import { waitsForAgent } from "../frame/waiting-now.ts";
import type { AgentNow, Kept, Listed, RecordEvent } from "../preview/model.ts";
import { forkName, type Kin } from "../workspace/fork-item.ts";
import { wordsOf } from "../workspace/live-agent.ts";
import { helperRow } from "../workspace/live-helpers.ts";
import { closedBeforeApplying } from "./closed-posting.ts";

const MINUTE_MS = 60_000;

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

/** The applications the person or days without activity settled, by their ids. */
export const settledIn = (threads: readonly ThreadState[]): ReadonlySet<string> =>
  new Set(threads.filter((state) => state.settledAt !== null).map((state) => state.applicationId));

/**
 * Whether an application the agent works on is at rest in Settled: settled by hand or by time, or
 * its posting closed before the person applied. One that was sent has its own status to show.
 */
export const atRest = (application: Listed, settledIds: ReadonlySet<string>): boolean =>
  atWork(application.status) &&
  (settledIds.has(application.id) || closedBeforeApplying(application));

/** Which applications `row` belongs with, and whether the person can fork it. */
export const kinOf = ({ forkable, family, cameFrom, fork }: ListedApplication): Kin => ({
  ...(forkable === undefined ? {} : { forkable }),
  ...(family === undefined ? {} : { family }),
  ...(cameFrom === undefined ? {} : { cameFrom }),
  ...(fork === undefined ? {} : { fork }),
});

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
    ...(row.followUpOn === undefined ? {} : { followUpOn: row.followUpOn }),
    ...kinOf(row),
  };
}

type Line = Pick<WaitingLine, "running" | "entries">;

/** What the agent or a helper does with a row now, by the `line`, or undefined for nothing. */
export function agentOn(
  line: Line | undefined,
  { id, helped }: Pick<Listed, "id" | "helped">,
): AgentNow | undefined {
  if (line?.running.includes(id) || helped) return "works";
  const entry = line?.entries.find(({ application }) => application === id);
  if (entry === undefined) return undefined;
  const { why, room, rests } = entry;
  return { why, room, ...(rests === undefined ? {} : { rests }) };
}

/**
 * An application worked on now, the agent's own first, or undefined. One whose agent asked
 * something stands still until the answer.
 */
export function atWorkNow(
  line: Pick<Line, "running"> | undefined,
  workingOn: readonly Pick<Listed, "id" | "agentAsks" | "helped">[],
): string | undefined {
  const running = workingOn.find(({ id, agentAsks }) => line?.running.includes(id) && !agentAsks);
  return (running ?? workingOn.find(({ helped }) => helped))?.id;
}

/**
 * `rows` with what the agent does with each, and the next step and the status of each application
 * at work as the sidebar has them, which reads the whole of it. One in the `line` waits for the
 * agent, whatever its last turn left, unless its helper works or waits for a yes.
 */
export function withSteps(
  rows: readonly Listed[],
  workingOn: readonly Listed[],
  line: Line | undefined,
): readonly Listed[] {
  const known = new Map(workingOn.map((one) => [one.id, one]));
  for (const { application } of line?.entries ?? []) {
    const one = known.get(application);
    if (one === undefined || !waitsForAgent(one, line)) continue;
    const { waiting: _answered, ...rest } = one;
    known.set(application, rest);
  }
  return rows.map((listed) => {
    const agent = agentOn(line, known.get(listed.id) ?? listed);
    const row = agent === undefined ? listed : { ...listed, agent };
    const { waiting, status } = known.get(row.id) ?? {};
    if (waiting === undefined || status === undefined || !atWork(row.status)) return row;
    return { ...row, waiting, status };
  });
}

/** Where a row opens: an application the agent works on in the Workspace, any other its record. */
export const hrefOf = (application: Listed): string =>
  `#${atWork(application.status) ? "workspace" : "applications"}/${application.id}`;

/** What happened to the application: the job saved, then each status it moved to. */
function eventsOf(record: KeptRecord): RecordEvent[] {
  const moves = record.moves.map(({ status, at, site }): RecordEvent =>
    status === "applied"
      ? { kind: "applied", at: new Date(at), ...(site === undefined ? {} : { site }) }
      : { kind: "moved", at: new Date(at), to: status },
  );
  return [{ kind: "saved", at: new Date(record.savedAt) }, ...moves];
}

/** The CV sent. A job is tailored once, so it is the first version made for it (Questions 13). */
function sentOf({ id, name, file }: NonNullable<KeptRecord["cv"]>): NonNullable<Kept["cv"]> {
  const sent = namedCvFile(file);
  return { from: id, name, version: 1, file: sent.name, whose: sent.whose };
}

/** The record as the page draws it, with `untitled` for a job not read yet. */
export function keptOf(record: KeptRecord, untitled: string): Kept {
  const { site, cv, job } = record;
  const listed = listedOf(record.application, untitled);
  const workers = record.workers.map(({ agent, helpers }) => ({
    agent: wordsOf(agent),
    helpers: helpers.map((helper) => helperRow(helper, null)),
  }));
  return {
    ...listed,
    role: forkName(record.family, listed.id) ?? listed.role,
    ...(site === null ? {} : { site }),
    siteConfirmed: site !== null,
    ...(cv === null ? {} : { cv: sentOf(cv) }),
    answers: record.answers,
    ...(job === null ? {} : { job }),
    events: eventsOf(record),
    ...(workers.length === 0 ? {} : { workers }),
    ...(record.family === undefined ? {} : { forks: record.family }),
    // Less than a minute says nothing.
    ...(record.activeMs < MINUTE_MS
      ? {}
      : { activeMinutes: Math.floor(record.activeMs / MINUTE_MS) }),
  };
}
