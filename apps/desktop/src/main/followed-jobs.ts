// The jobs of followed employers in the lists of Find jobs (ARCHITECTURE §6.4 and §6.6): which new
// ones the list has not. A job is told by its employer's place on a system and its id, as its page has
// more than one address.
import { keptOff } from "@applycalm/browser-engine/guard/managed";
import {
  type listEmployers,
  newPostings,
  type NewPosting,
  storedEmployers,
} from "@applycalm/core/followed-employers";
import { followedLook } from "@applycalm/core/followed-looks";
import { addressesBy } from "@applycalm/core/found-jobs";
import { JOBS_MAX } from "@applycalm/core/job-groups";
import type { ReadJob } from "@applycalm/core/job-looks";
import { keyOf } from "@applycalm/core/job-standing";
import type { Effect } from "effect";
import type { FollowState } from "../shared/scout.ts";
import { type Board, boardAt, feedOf, jobPage, pagesOf, placeOn } from "./job-systems.ts";
import { standsAt } from "./system-stand-in.ts";
import type { Workspace } from "./workspace.ts";

export interface FollowedJobs {
  /** The new jobs of those employers that the list has not, the newest first, at most forty. */
  readonly toCompare: (employers: readonly number[]) => Promise<readonly ReadJob[]>;
  /** Those of `jobs` that the list has not by now, as a page may have given one meanwhile. */
  readonly notYet: (jobs: readonly ReadJob[]) => Promise<readonly ReadJob[]>;
  /** How many jobs of each of the `employers` wait there. */
  readonly waiting: (employers: Listed) => Promise<ReadonlyMap<number, number>>;
  /** Tells of a job's addresses whether its employer can be followed, or is. */
  readonly standing: () => Promise<(addresses: readonly string[]) => FollowState>;
}

type Listed = Effect.Success<typeof listEmployers>;

const listKey = (board: Board) => feedOf(board).toLowerCase();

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

/** Whether the AI may read of the job at `address`: a list has words of a site it may have to stay off. */
export const mayReadOf = (address: string): boolean => !pagesOf(address).some(keptOff);

const mayRead = ({ system, board, job }: Pick<NewPosting, "system" | "board" | "job">): boolean =>
  mayReadOf(jobPage({ system, board }, job));

export function followedJobs(workspace: Workspace, standIn?: string): FollowedJobs {
  const stands = standsAt(standIn);
  const placeOf = placeOn(standIn);
  /** The place of every job the list has. */
  const inList = async (): Promise<ReadonlySet<string | undefined>> => {
    const search = await workspace(followedLook);
    if (search === undefined) return new Set();
    return new Set([...(await workspace(addressesBy(search, null)))].map(placeOf));
  };
  return {
    toCompare: async (employers) => {
      const had = await inList();
      return (await workspace(newPostings))
        .filter((job) => employers.includes(job.employer) && !had.has(keyOf(job)) && mayRead(job))
        .slice(0, JOBS_MAX)
        .map(readJobAt(stands));
    },
    notYet: async (jobs) => {
      const had = await inList();
      return jobs.filter(({ address }) => !had.has(placeOf(address)));
    },
    waiting: async (employers) => {
      const had = await inList();
      const waits = ({ system, board, jobs }: Listed[number]) =>
        jobs
          .map(({ job }) => ({ system, board, job }))
          .filter((one) => !had.has(keyOf(one)) && mayRead(one)).length;
      return new Map(employers.map((employer) => [employer.id, waits(employer)]));
    },
    standing: async () => {
      const followed = new Set((await workspace(storedEmployers)).map(listKey));
      return (addresses) => {
        const board = addresses.map((each) => boardAt(stands.from(each))).find((each) => each);
        if (board === undefined) return "none";
        return followed.has(listKey(board)) ? "followed" : "open";
      };
    },
  };
}
