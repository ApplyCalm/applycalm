// The page a list was read from, and whether the way back to it leads anywhere.
import type { Look } from "../../shared/find-jobs.ts";

/** Whether `look` offers to open its page, while the browser has the page at `onShow`, if any. */
export function offersPage(
  { page, stage, problem, unlinked }: Pick<Look, "page" | "stage" | "problem" | "unlinked">,
  onShow: string | undefined,
): boolean {
  if (page === null || page === onShow || stage === "reading" || stage === "judging") return false;
  // The page of jobs without links is where the person opens one by hand.
  return problem !== "noList" || unlinked > 0;
}
