// The question that puts the new jobs of followed employers in their list, asked from the start of
// Find jobs and from that list (ARCHITECTURE §6.6).
import { createContext } from "react";
import type { Look } from "../../shared/find-jobs.ts";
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
 */
export const asksWhose = (
  { follows, pages }: Pick<Look, "follows"> & Pick<TheirList, "pages">,
  waiting: number,
): boolean => follows && (waiting > 0 || !pages);

/**
 * Whether an employer is ticked in the question: as the person has it, or before that as they `named`
 * it when the question was asked the last time, or else yes.
 */
export const isTicked = (
  employer: string,
  picks: ReadonlyMap<string, boolean>,
  named: readonly string[] | undefined,
): boolean => picks.get(employer) ?? named?.includes(employer) ?? true;

/** How many new jobs of followed employers their list has not. */
export const waitingJobs = (followed: Followed | undefined): number =>
  followed !== undefined && "employers" in followed
    ? followed.employers.reduce((sum, { waiting }) => sum + waiting, 0)
    : 0;
