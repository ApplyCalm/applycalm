// What stands after the jobs of a list, from saved facts alone (ARCHITECTURE §6.6).
import { JOBS_MAX } from "@applycalm/core/job-groups";
import type { Look } from "../../shared/find-jobs.ts";

type Ends = Pick<Look, "stage" | "goesOn" | "searched">;
type Stands = Ends & Pick<Look, "total" | "leftOnPage" | "againOf"> & { readonly jobs: number };

/**
 * `rest`: so many more jobs of the page. `more`: there may be more. `seen`: the same after jobs from
 * before. `end`: no way on was found.
 */
export type WayOn =
  | { readonly kind: "rest"; readonly next: number }
  | { readonly kind: "more" | "seen" | "end" };

/** The way on under the jobs of a list. One the reading stopped early on has it in its notice. */
export function wayOn(list: Stands): WayOn | undefined {
  const { stage, jobs, goesOn, total, leftOnPage, againOf } = list;
  if (stage !== "done" || jobs === 0 || stoppedEarly(list) !== undefined) return undefined;
  // After a look at several pages, it would be the way on from the last of them alone.
  if (againOf !== null && againOf > 1) return undefined;
  if (goesOn === "more" || goesOn === "end" || goesOn === "seen") return { kind: goesOn };
  if (leftOnPage > 0) return { kind: "rest", next: Math.min(leftOnPage, JOBS_MAX) };
  // A list read before ApplyCalm showed more of one says nothing of what comes after it.
  return goesOn === null && total !== null && total > jobs ? { kind: "more" } : undefined;
}

export type StoppedEarly = Exclude<Look["goesOn"], "more" | "end" | "seen" | null>;

/**
 * Why the reading stopped before the end of the list, until the look's next step. It is known while
 * the AI still sorts the part read before that. A look that failed or was stopped says so alone.
 */
export function stoppedEarly({ stage, goesOn, searched }: Ends): StoppedEarly | undefined {
  if (searched || !["reading", "judging", "done"].includes(stage)) return undefined;
  if (goesOn === null || goesOn === "more" || goesOn === "end" || goesOn === "seen")
    return undefined;
  return goesOn;
}
