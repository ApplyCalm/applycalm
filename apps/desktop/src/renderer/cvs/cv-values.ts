// Reads a CV's form into what the main process takes, and names what is missing.
import { CV_SUMMARY_MAX } from "@applycalm/core/phone-link/cvs";
import { CV_ENTRIES_MAX } from "../../shared/cv-sheet.ts";
import type { CvEditInput, CvEntryChoice } from "../../shared/cvs.ts";
import type { Fields, Problem, Read } from "@applycalm/core/profile-forms";

/** What the form holds beside its text fields. */
export type CvPicks = Omit<CvEditInput, "name" | "title" | "summary">;

/** The entries a CV that shows `ids` may show as well: none once it holds as many as a save takes. */
export const entriesToAdd = (
  choices: readonly CvEntryChoice[],
  ids: readonly string[],
): readonly CvEntryChoice[] => {
  if (ids.length >= CV_ENTRIES_MAX) return [];
  const shown = new Set(ids);
  return choices.filter(({ id }) => !shown.has(id));
};

export function readCv(get: Fields, picks: CvPicks): Read<CvEditInput, "name" | "summary"> {
  const [name, title, summary] = [get("name").trim(), get("title").trim(), get("summary").trim()];
  const problems: Partial<Record<"name" | "summary", Problem>> = {};
  if (name === "") problems.name = "required";
  if (summary.length > CV_SUMMARY_MAX) problems.summary = "tooLong";
  if (Object.keys(problems).length > 0) return { problems };
  return { input: { ...picks, name, title, summary } };
}
