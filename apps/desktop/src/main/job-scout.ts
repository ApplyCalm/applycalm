// The job scout (ROADMAP, Phase 5; ARCHITECTURE §6.4). While the app runs, it asks for the public
// job list of each employer the person follows about once a day, one at a time, and keeps the new
// jobs for the page. With no AI, no tab and nothing started by itself.
import { listApplications } from "@applycalm/core/applications";
import { ownAddresses } from "@applycalm/core/delete";
import {
  type Employer,
  employersDue,
  followEmployer,
  type FoundJob,
  type JobSystem,
  keepAsked,
  keepJobs,
  keepProblem,
  type ListProblem,
  newJob,
  stopFollowing,
  type StoredEmployer,
  storedEmployers,
} from "@applycalm/core/followed-employers";
import { Effect } from "effect";
import type { FollowState, StartFoundResult } from "../shared/scout.ts";
import { type Board, boardAt, feedOf, jobPage, jobsIn, nameOf } from "./job-systems.ts";
import type { StartResult, StartsAs } from "./job-start.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { pageAt } from "./posting-request.ts";
import { standsAt } from "./system-stand-in.ts";
import type { Workspace } from "./workspace.ts";

// The most of a feed that is read. Lever's and Ashby's feeds carry every job's description, so a few
// hundred jobs take a few million characters.
const LONGEST_FEED = 10_000_000;

// The scout looks for a list due each hour, so each is asked for about once a day.
const SWEEP_MS = 60 * 60 * 1000;

export interface JobScoutOptions {
  readonly workspace: Workspace;
  /** Starts an application on a job's page, as a pasted link does. */
  readonly start: (address: string, as: StartsAs) => Promise<StartResult>;
  /** Tells the page that the followed employers or their jobs changed. */
  readonly changed: () => void;
  /** Hears why a round nobody waits for stopped. */
  readonly failed: (error: unknown) => void;
  /** In a test build, the server of this computer that answers in place of every system. */
  readonly standIn?: string | undefined;
}

export interface JobScout {
  /** Asks for each list due now, one at a time. */
  readonly sweep: () => Promise<void>;
  /** The same with nobody to wait for it, so a failure goes to `failed`. */
  readonly sweepAlone: () => void;
  /** Follows the employer at `address`, or answers false when it is on no system the scout reads. */
  readonly follow: (address: string, words: string) => Promise<boolean>;
  /** Whether the employer of `application` can be followed, or is. */
  readonly followState: (application: number) => Promise<FollowState>;
  readonly followFrom: (application: number) => Promise<void>;
  /**
   * Follows the employer of a job of a list, by its `addresses`, and answers with its id. Answers
   * undefined where it is followed already, so an undo never ends an older follow.
   */
  readonly followJob: (
    addresses: readonly string[],
    company: string,
  ) => Promise<number | undefined>;
  readonly stop: (employer: number) => Promise<void>;
  readonly start: (job: number) => Promise<StartFoundResult>;
}

/** One employer's list, however its address writes the letters. */
const listKey = (board: Board) => feedOf(board).toLowerCase();

type Read = { readonly jobs: readonly FoundJob[] } | { readonly problem: ListProblem };

/** What the answer's status alone says is wrong, if anything. */
function wrongIn(status: number): ListProblem | undefined {
  if (status === 200) return undefined;
  if (status === 404 || status === 410) return "gone";
  if (status >= 500 && status < 600) return "noAnswer";
  return status >= 400 ? "refused" : "unreadable";
}

/** Asks for the list of `board` once, at `address`, and reads the answer. */
async function listAt(board: Board, address: string): Promise<Read> {
  const answer = await pageAt(address, LONGEST_FEED);
  if (answer === undefined) return { problem: "noAnswer" };
  const problem = wrongIn(answer.status);
  if (problem !== undefined) return { problem };
  if (answer.page.length > LONGEST_FEED) return { problem: "tooLong" };
  const jobs = jobsIn(board, answer.page);
  if (jobs === undefined) return { problem: "unreadable" };
  return jobs === "tooLong" ? { problem: jobs } : { jobs };
}

/** Asks for each list due now, one after the other, and keeps what each said. */
async function readDue(
  { workspace, changed }: JobScoutOptions,
  at: (board: Board) => string,
): Promise<void> {
  const asked = new Set<number>();
  // A system that refused one list is not asked for another in the same round.
  const refused = new Set<JobSystem>();
  // Looked up before each request, so an employer the person just stopped following is not asked.
  const next = async () =>
    (await workspace(employersDue)).find(
      ({ id, system }) => !asked.has(id) && !refused.has(system),
    );
  const read = async (employer: StoredEmployer) => {
    const { id, system } = employer;
    asked.add(id);
    // If the app cannot record what it asked, this throws and it stops contacting the systems.
    if (!(await workspace(keepAsked(id)))) return;
    const list = await listAt(employer, at(employer));
    if ("problem" in list && list.problem === "refused") refused.add(system);
    const kept = await workspace(
      "jobs" in list ? keepJobs(id, list.jobs) : keepProblem(id, list.problem),
    );
    if (kept) changed();
  };
  for (let employer = await next(); employer !== undefined; employer = await next())
    await read(employer);
}

/** The employer whose list, job or form is at one of the addresses, and whether it is followed. */
const employerIn =
  (workspace: Workspace, stands: ReturnType<typeof standsAt>) =>
  async (addresses: readonly string[]) => {
    const board = addresses.map((each) => boardAt(stands.from(each))).find((each) => each);
    if (board === undefined) return undefined;
    const all = await workspace(storedEmployers);
    return { board, followed: all.some((each) => listKey(each) === listKey(board)) };
  };

const stateOf = (employer: { readonly followed: boolean } | undefined): FollowState => {
  if (employer === undefined) return "none";
  return employer.followed ? "followed" : "open";
};

/** The employer an application is with, by its job link or its form, and whether it is followed. */
const employersOf = (workspace: Workspace, stands: ReturnType<typeof standsAt>) => {
  const employerAt = employerIn(workspace, stands);
  return {
    employerAt,
    employerOf: async (application: number) =>
      employerAt(await workspace(ownAddresses(application))),
  };
};

/** Whether the employer of an application can be followed, or is. */
export const followStateIn = (workspace: Workspace, standIn: string | undefined) => {
  const { employerOf } = employersOf(workspace, standsAt(standIn));
  return async (application: number) => stateOf(await employerOf(application));
};

/** Starts an application on a new job, once however often it is pressed. */
function startsFound(
  { workspace, start, changed }: JobScoutOptions,
  stands: ReturnType<typeof standsAt>,
) {
  // The jobs whose application is being made. From then on it tells itself that they are started.
  const making = new Set<number>();
  return async (id: number): Promise<StartFoundResult> => {
    if (making.has(id)) return { kind: "gone" };
    making.add(id);
    try {
      const job = await workspace(newJob(id));
      if (job === undefined) return { kind: "gone" };
      const started = await start(stands.to(jobPage(job, job.job)), { roleTitle: job.title });
      if (started.kind !== "started") throw new Error("A found job's address is no link");
      return { kind: "started", application: String(started.application) };
    } finally {
      making.delete(id);
      changed();
    }
  };
}

export function jobScout(options: JobScoutOptions): JobScout {
  const { workspace, changed, failed } = options;
  const stands = standsAt(options.standIn);
  const { employerAt, employerOf } = employersOf(workspace, stands);
  const rounds = oneAtATime();
  const at = (board: Board) => stands.to(feedOf(board));
  // When each list of an employer no longer followed may be asked for again, so following it once
  // more does not ask twice in a day.
  const notBefore = new Map<string, number>();
  const sweep = () => rounds.inTurn(() => readDue(options, at));
  const sweepAlone = () => void sweep().catch(failed);
  const follow = async (employer: Employer) => {
    const followed = await workspace(followEmployer(employer, notBefore.get(listKey(employer))));
    changed();
    sweepAlone();
    return followed;
  };
  return {
    sweep,
    sweepAlone,
    follow: async (address, words) => {
      const board = boardAt(stands.from(address.trim()));
      if (board === undefined) return false;
      await follow({ ...board, name: nameOf(board), words });
      return true;
    },
    followState: followStateIn(workspace, options.standIn),
    followFrom: async (application) => {
      const employer = await employerOf(application);
      if (employer === undefined) return;
      const { board } = employer;
      const row = (await workspace(listApplications)).find(({ id }) => id === application);
      await follow({ ...board, name: row?.company?.trim() || nameOf(board), words: "" });
    },
    followJob: async (addresses, company) => {
      const employer = await employerAt(addresses);
      if (employer === undefined || employer.followed) return undefined;
      const { board } = employer;
      const name = company.trim() || nameOf(board);
      const { id, isNew } = await follow({ ...board, name, words: "" });
      // Another press may have followed it since, and then the undo is that one's.
      return isNew ? id : undefined;
    },
    stop: async (id) => {
      const employer = (await workspace(storedEmployers)).find((each) => each.id === id);
      // A second press finds it stopped, which is what it asks for.
      const gone = Effect.catchTag(stopFollowing(id), "EmployerNotFound", () => Effect.void);
      await workspace(gone);
      if (employer !== undefined) notBefore.set(listKey(employer), Date.parse(employer.dueAt));
      changed();
    },
    start: startsFound(options, stands),
  };
}

/** Asks for each list due now, then looks again each hour while the app runs. */
export function scoutHourly(scout: JobScout): void {
  scout.sweepAlone();
  setInterval(scout.sweepAlone, SWEEP_MS);
}
