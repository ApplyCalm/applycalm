// The question that puts the new jobs of followed employers in their list, asked from the start of
// Find jobs and from that list (ARCHITECTURE §6.6).
import { createContext } from "react";
import type { Look } from "../../shared/find-jobs.ts";
import type { Followed } from "../employers/use-followed.ts";
import { canLookAgain } from "./page-list.ts";

/** Opens the question. Undefined where Look again goes to the pages of the list at once. */
export const FollowedAskContext = createContext<(() => void) | undefined>(undefined);

/**
 * Whether Look again on `look` asks whose new jobs to compare. With `waiting` none, it goes to the
 * pages the person read into the list, and says that nothing is new where there is no page either.
 */
export const asksWhose = (look: Pick<Look, "follows" | "pages">, waiting: number): boolean =>
  look.follows && (waiting > 0 || !canLookAgain(look));

/** How many new jobs of followed employers their list has not. */
export const waitingJobs = (followed: Followed | undefined): number =>
  followed !== undefined && "employers" in followed
    ? followed.employers.reduce((sum, { waiting }) => sum + waiting, 0)
    : 0;
