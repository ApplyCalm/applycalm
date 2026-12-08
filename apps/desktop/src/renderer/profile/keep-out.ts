import type { CvUse, EntryInput } from "../../shared/profile.ts";

/**
 * The CVs that stop showing the entry when the form's save keeps it out of CVs. None when it
 * stays in CVs, is new, or no CV shows it.
 */
export function cvsLosing(input: EntryInput, cvs: readonly CvUse[]): readonly CvUse[] {
  const { entryId } = input;
  if (input.useInCvs || entryId === null) return [];
  return cvs.filter((cv) => cv.rows.includes(entryId));
}
