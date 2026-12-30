import type { ListedApplication } from "../../shared/applications.ts";
import type { ApplyCalmBridge } from "../../shared/bridge.ts";
import type { JobView } from "../../shared/job.ts";
import type { SavedSearch } from "../../shared/searches.ts";
import type { ThreadState } from "../../shared/threads.ts";
import { kinOf, listedOf, settledIn } from "../applications/live-record.ts";
import { latestMoves } from "../latest.ts";
import type { Listed } from "../preview/model.ts";
import { askedAddress } from "../turn/asked-address.ts";
import { jobSummary } from "../workspace/live-job.ts";
import type { FrameData } from "./frame-data.ts";
import { unreadJobs } from "./line-rows.ts";
import { workingOnRows } from "./working-on.ts";

export type Working = Pick<
  FrameData,
  "workingOn" | "settled" | "sent" | "now" | "threads" | "searches" | "line" | "unread"
>;

interface Lists extends Pick<Working, "line"> {
  readonly rows: readonly ListedApplication[];
  readonly threads: readonly ThreadState[];
  readonly searches: readonly SavedSearch[];
}
type GetJob = ApplyCalmBridge["getJob"];

interface Summary {
  readonly key: string;
  readonly family: string | undefined;
  readonly shown: Listed;
}

interface Previous {
  readonly summaries: ReadonlyMap<string, Summary>;
  readonly changed: ReadonlySet<string>;
}

interface Read {
  readonly frame: Working;
  readonly summaries: Map<string, Summary>;
}

function fallback(row: ListedApplication, untitled: string): Listed {
  // A missing CV can hide the exact next step. The saved status still tells who needs to act.
  const saved = listedOf(row, untitled);
  return saved.status === "needsYou" || saved.status === "ready"
    ? { ...saved, waiting: "savedStatus" }
    : saved;
}

function askedIn(view: JobView): Pick<Listed, "asked"> {
  const asked = askedAddress(view);
  return asked === undefined ? {} : { asked };
}

// An archived or deleted copy can change which next step the others have.
function linkedJobs(rows: readonly ListedApplication[], changed: ReadonlySet<string>) {
  const copies = rows.filter((row) => row.family !== undefined);
  const groups = Map.groupBy(copies, (row) => row.family);
  const linked = new Map<string, { key: string; refresh: boolean }>();
  for (const members of groups.values()) {
    const family = {
      key: JSON.stringify(members.map(({ id, changedAt, status }) => [id, changedAt, status])),
      refresh: members.some(({ id }) => changed.has(id)),
    };
    for (const { id } of members) linked.set(id, family);
  }
  return linked;
}

async function readWorking(
  { rows, threads, searches, line }: Lists,
  previous: Previous,
  getJob: GetJob,
  untitled: string,
): Promise<Read> {
  const { working, settled } = workingOnRows(rows, settledIn(threads));
  const summaries = new Map<string, Summary>();
  const linked = linkedJobs(rows, previous.changed);
  const waiting = new Set(line?.entries.map(({ application }) => application));
  const workingOn = await Promise.all(
    working.map(async (row) => {
      const { id } = row;
      const family = linked.get(id);
      const key = JSON.stringify([row, line?.running.includes(id), waiting.has(id)]);
      const last = previous.summaries.get(id);
      if (
        line !== undefined &&
        !previous.changed.has(id) &&
        !family?.refresh &&
        last?.key === key &&
        last.family === family?.key
      ) {
        summaries.set(id, last);
        return last.shown;
      }
      let view: JobView;
      try {
        view = await getJob(id);
      } catch (error) {
        console.error(error);
        return fallback(row, untitled);
      }
      const shown = { ...jobSummary(view, untitled), ...askedIn(view), ...kinOf(row) };
      if (line !== undefined) summaries.set(id, { key, family: family?.key, shown });
      return shown;
    }),
  );
  return {
    summaries,
    frame: {
      workingOn,
      settled: settled.map((row) => listedOf(row, untitled)),
      sent: rows.flatMap(({ sentAt }) => (sentAt === undefined ? [] : [sentAt])),
      now: new Date(),
      threads,
      searches,
      ...(line === undefined ? {} : { line }),
      unread: unreadJobs(rows, threads),
    },
  };
}

/** Only a read that reached the screen can supply rows for the next update. */
export function workingReads(untitled: string, getJob: GetJob, keep: (frame: Working) => void) {
  const latest = latestMoves();
  let summaries = new Map<string, Summary>();
  const changed = new Set<string>();
  return {
    stop: latest.shown,
    read: async (lists: Promise<Lists>, cause?: { readonly job: string } | "searches") => {
      const current = latest.begin();
      // Remember every notification until a read finishes, even when a newer one overtakes it.
      if (cause === undefined) summaries.clear();
      else if (cause !== "searches") changed.add(cause.job);
      const data = await lists;
      if (!current()) return;
      const next = await readWorking(data, { summaries, changed }, getJob, untitled);
      if (!current()) return;
      changed.clear();
      summaries = next.summaries;
      keep(next.frame);
    },
  };
}
