// The jobs of followed employers in the lists of Find jobs (ARCHITECTURE §6.4 and §6.6): which new
// ones the list has not. A job is told by its employer's place on a system and its id, as its page has
// more than one address.
import { listEmployers, newPostings, type NewPosting } from "@applycalm/core/followed-employers";
import { followedLook } from "@applycalm/core/followed-looks";
import { allAddresses, jobsOf } from "@applycalm/core/found-jobs";
import { JOBS_MAX } from "@applycalm/core/job-groups";
import type { ReadJob } from "@applycalm/core/job-looks";
import { keyOf } from "@applycalm/core/job-standing";
import type { FollowState } from "../shared/scout.ts";
import { type Board, boardAt, feedOf, jobPage, placeOn } from "./job-systems.ts";
import { standsAt } from "./system-stand-in.ts";
import type { Workspace } from "./workspace.ts";

export interface FollowedJobs {
  /** The new jobs of those employers that the list has not, the newest first, at most forty. */
  readonly toCompare: (employers: readonly number[]) => Promise<readonly ReadJob[]>;
  /** How many of them wait there, by employer. */
  readonly waiting: () => Promise<ReadonlyMap<number, number>>;
  /** Tells of a job's addresses whether its employer can be followed, or is. */
  readonly standing: () => Promise<(addresses: readonly string[]) => FollowState>;
}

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

export function followedJobs(workspace: Workspace, standIn?: string): FollowedJobs {
  const stands = standsAt(standIn);
  const placeOf = placeOn(standIn);
  /** The jobs that wait to be compared. */
  const open = async (): Promise<readonly NewPosting[]> => {
    const search = await workspace(followedLook);
    const rows = search === undefined ? [] : await workspace(jobsOf(search));
    const had = new Set([...allAddresses(rows)].map(placeOf));
    return (await workspace(newPostings)).filter((posting) => !had.has(keyOf(posting)));
  };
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
