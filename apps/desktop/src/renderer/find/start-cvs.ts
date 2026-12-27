// The CV each chosen job goes with (screen 3 of the approved design): the one that fits it best,
// or the person's own pick.
import type { CvRow } from "../../shared/cvs.ts";
import type { FoundJob } from "../../shared/find-jobs.ts";

export type OfferedCv = Pick<CvRow, "id" | "name" | "title">;
/** The person's own picks, by job. */
export type Picks = ReadonlyMap<string, string>;

export interface JobCv {
  readonly job: FoundJob;
  readonly cv: OfferedCv;
  /** Whether the AI said that no other fits this job better. */
  readonly best: boolean;
}

/** The CV of each of `jobs`. One nobody compared takes the first of `cvs`, the one used last. */
export function jobCvs(
  jobs: readonly FoundJob[],
  cvs: readonly OfferedCv[],
  picks: Picks,
): readonly JobCv[] {
  const offered = (id: string | null | undefined) => cvs.find((cv) => cv.id === id);
  return jobs.flatMap((job) => {
    const cv = offered(picks.get(job.id)) ?? offered(job.cv) ?? cvs[0];
    return cv === undefined ? [] : [{ job, cv, best: cv.id === job.cv }];
  });
}
