// Reads a CV's form into what the main process takes, and names what is missing.
import { CV_SUMMARY_MAX } from "@applycalm/core/phone-link/cvs";
import type { CvEditInput } from "../../shared/cvs.ts";
import type { Fields, Problem, Read } from "../profile/form-values.ts";

/** What the form holds beside its text fields. */
export type CvPicks = Pick<CvEditInput, "id" | "language" | "entries" | "skillOrder" | "template">;

export function readCv(get: Fields, picks: CvPicks): Read<CvEditInput, "name" | "summary"> {
  const [name, title, summary] = [get("name").trim(), get("title").trim(), get("summary").trim()];
  const problems: Partial<Record<"name" | "summary", Problem>> = {};
  if (name === "") problems.name = "required";
  if (summary.length > CV_SUMMARY_MAX) problems.summary = "tooLong";
  if (Object.keys(problems).length > 0) return { problems };
  return { input: { ...picks, name, title, summary } };
}
