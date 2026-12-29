// The question that puts the new jobs of followed employers in their list, asked from the start of
// Find jobs and from that list (ARCHITECTURE §6.6).
import { JOBS_MAX } from "@applycalm/core/job-groups";
import { createContext } from "react";
import type { Look } from "../../shared/find-jobs.ts";
import type { FollowedEmployer } from "../../shared/scout.ts";
import type { Followed } from "../employers/use-followed.ts";

/** The list of followed employers' jobs, and whether the person read a page into it too. */
export interface TheirList extends Pick<Look, "id"> {
  readonly pages: boolean;
}

/** The question about followed employers, for the parts of their list. */
export interface FollowedQuestion extends Pick<TheirList, "pages"> {
  readonly open: () => void;
}

/** Undefined where Look again goes to the pages of the list at once. */
export const FollowedAskContext = createContext<FollowedQuestion | undefined>(undefined);

/**
 * Whether the press to look for more on a list asks whose new jobs to compare. With `waiting` none, it
 * goes to the pages the person read into the list, and says that nothing is new where there is none.
 * While nobody knows how many wait, it asks, as the question reads them or says why it can't.
 */
export const asksWhose = (
  { follows, pages }: Pick<Look, "follows"> & Pick<TheirList, "pages">,
  waiting: number | undefined,
): boolean => follows && (waiting !== 0 || !pages);

/**
 * Whether an employer is ticked in the question: as the person has it, or before that as they `named`
 * it when the question was asked the last time, or else yes.
 */
export const isTicked = (
  employer: string,
  picks: ReadonlyMap<string, boolean>,
  named: readonly string[] | undefined,
): boolean => picks.get(employer) ?? named?.includes(employer) ?? true;

/** How many new jobs the `employers` have that their list has not. */
export const waitingOf = (employers: readonly Pick<FollowedEmployer, "waiting">[]): number =>
  employers.reduce((sum, { waiting }) => sum + waiting, 0);

/** The same of all followed employers, or undefined while they are not read. */
export const waitingJobs = (followed: Followed | undefined): number | undefined =>
  followed !== undefined && "employers" in followed ? waitingOf(followed.employers) : undefined;

/**
 * How many jobs the question's press compares, or undefined where it has none. With no job there,
 * the `pages` of the list are left to look at, also where the employers could not be read.
 */
export function manyToCompare(
  followed: Followed | undefined,
  ticked: number,
  pages: boolean,
): number | undefined {
  const waiting = waitingJobs(followed) ?? 0;
  if (followed === undefined || (waiting === 0 && !pages)) return undefined;
  return Math.min(ticked, JOBS_MAX);
}
