// The CV each chosen job goes with: the one that fits it best, or the person's own pick (the
// desktop's renderer/find/start-cvs.ts).
import type { PhoneFound } from "@applycalm/core/phone-link/find-jobs";

/** The person's own picks, by job. */
export type Picks = ReadonlyMap<string, string>;

interface Cv {
  readonly id: string;
  readonly name: string;
  readonly title: string;
}

export interface JobCv {
  readonly job: PhoneFound;
  readonly cv: Cv;
  /** Whether no other fits this job better, as far as the agent said. */
  readonly best: boolean;
}

/** The CV of each of `jobs`. One nobody compared takes the first of `cvs`, the one used last. */
export function jobCvs(
  jobs: readonly PhoneFound[],
  cvs: readonly Cv[],
  picks: Picks,
): readonly JobCv[] {
  const offered = (id: string | null | undefined) => cvs.find((cv) => cv.id === id);
  return jobs.flatMap((job) => {
    const cv = offered(picks.get(job.id)) ?? offered(job.cv) ?? cvs[0];
    return cv === undefined ? [] : [{ job, cv, best: cv.id === job.cv }];
  });
}
