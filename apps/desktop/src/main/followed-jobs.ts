// The jobs of followed employers in the lists of Find jobs (ARCHITECTURE §6.4 and §6.6): which new
// ones the list has not, and the one standing a job has there and on the employers' page. A job is
// told by its employer's place on a system and its id, as its page has more than one address.
import {
  dismissJob,
  type JobAt,
  jobPlace,
  listEmployers,
  newPostings,
  noteJob,
  type NewPosting,
} from "@applycalm/core/followed-employers";
import { everyAddress, followedLook } from "@applycalm/core/followed-looks";
import { allAddresses, jobsOf, sayNo } from "@applycalm/core/found-jobs";
import { JOBS_MAX } from "@applycalm/core/job-groups";
import type { ReadJob } from "@applycalm/core/job-looks";
import type { FollowState } from "../shared/scout.ts";
import { type Board, boardAt, feedOf, jobAt, jobPage } from "./job-systems.ts";
import { standsAt } from "./system-stand-in.ts";
import type { Workspace } from "./workspace.ts";

export interface FollowedJobs {
  /** The new jobs of those employers that the list has not, the newest first, at most forty. */
  readonly toCompare: (employers: readonly number[]) => Promise<readonly ReadJob[]>;
  /** How many of them wait there, by employer. */
  readonly waiting: () => Promise<ReadonlyMap<number, number>>;
  /** Says no to a job of a list, or takes that back, wherever that job of an employer stands. */
  readonly saysNo: (search: number, job: number, no: boolean) => Promise<void>;
  /** Dismisses a job on the employers' page, and so in every list. */
  readonly dismisses: (job: number) => Promise<void>;
  /** Has the employers' page follow what the list of `search` says of its jobs. */
  readonly settles: (search: number) => Promise<void>;
  /** Tells of a job's addresses whether its employer can be followed, or is. */
  readonly standing: () => Promise<(addresses: readonly string[]) => FollowState>;
}

const keyOf = ({ system, board, job }: JobAt) => [system, board.toLowerCase(), job].join("\n");
const listKey = (board: Board) => feedOf(board).toLowerCase();

/** Where a job of an employer is, by any of its addresses, and every list that has it. */
function placesIn(workspace: Workspace, stands: ReturnType<typeof standsAt>) {
  const placeOf = (address: string) => jobAt(stands.from(address));
  const placesOf = (addresses: Iterable<string>): readonly JobAt[] =>
    [...addresses].flatMap((address) => placeOf(address) ?? []);
  /** The jobs that wait to be compared. */
  const open = async (): Promise<readonly NewPosting[]> => {
    const search = await workspace(followedLook);
    const rows = search === undefined ? [] : await workspace(jobsOf(search));
    const had = new Set(placesOf(allAddresses(rows)).map(keyOf));
    return (await workspace(newPostings)).filter((posting) => !had.has(keyOf(posting)));
  };
  /** Has every list say the same of the job at `place`. */
  const spreads = async (place: JobAt, no: boolean) => {
    const key = keyOf(place);
    for (const { search, job, address } of await workspace(everyAddress)) {
      const at = placeOf(address);
      if (at !== undefined && keyOf(at) === key) await workspace(sayNo(search, job, no));
    }
  };
  return { placesOf, open, spreads };
}

/** A new job of an employer as a row of a list, before an AI read it. */
const readJobAt =
  (stands: ReturnType<typeof standsAt>) =>
  ({ system, board, job, name, title, place, words }: NewPosting): ReadJob => ({
    address: stands.to(jobPage({ system, board }, job)),
    title,
    company: name,
    place,
    pay: "",
    words: [title, name, place, words].filter((part) => part !== "").join("\n"),
    wishes: {},
    facts: [],
  });

export function followedJobs(workspace: Workspace, standIn?: string): FollowedJobs {
  const stands = standsAt(standIn);
  const { placesOf, open, spreads } = placesIn(workspace, stands);
  return {
    toCompare: async (employers) =>
      (await open())
        .filter(({ employer }) => employers.includes(employer))
        .slice(0, JOBS_MAX)
        .map(readJobAt(stands)),
    waiting: async () =>
      new Map(
        [...Map.groupBy(await open(), ({ employer }) => employer)].map(([id, jobs]) => [
          id,
          jobs.length,
        ]),
      ),
    saysNo: async (search, job, no) => {
      await workspace(sayNo(search, job, no));
      const row = (await workspace(jobsOf(search))).find(({ id }) => id === job);
      if (row === undefined) return;
      for (const place of placesOf(allAddresses([row])))
        // A job of an employer they don't follow has its no in that list alone.
        if (await workspace(noteJob(place, no ? "no" : "undone"))) await spreads(place, no);
    },
    dismisses: async (job) => {
      const place = await workspace(jobPlace(job));
      await workspace(dismissJob(job));
      if (place !== undefined) await spreads(place, true);
    },
    settles: async (search) => {
      for (const row of await workspace(jobsOf(search))) {
        if (!row.no && row.application === null) continue;
        for (const place of placesOf(allAddresses([row])))
          await workspace(noteJob(place, row.application === null ? "no" : "started"));
      }
    },
    standing: async () => {
      const followed = new Set((await workspace(listEmployers)).map(listKey));
      return (addresses) => {
        const board = addresses.map((each) => boardAt(stands.from(each))).find((each) => each);
        if (board === undefined) return "none";
        return followed.has(listKey(board)) ? "followed" : "open";
      };
    },
  };
}
