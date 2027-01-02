// The review's fields that hold more than the app keeps of one until the person comes back to it.
import type { Fields } from "@applycalm/core/profile-forms";
import type { ImportReview } from "@applycalm/core/import-review";
import { FIELD_KEPT_MAX } from "../../shared/import-state.ts";
import { type ProblemsByField, readSave, tooLong } from "@applycalm/core/import-read";

/** The fields too long to be kept for when the person comes back to the review. */
export const notKept = (values: Readonly<Record<string, string>>): ProblemsByField =>
  Object.fromEntries(
    Object.entries(values).flatMap(([name, value]) => {
      const problem = tooLong(value, FIELD_KEPT_MAX);
      return problem === undefined ? [] : [[name, problem]];
    }),
  );

/** What is wrong with the `typed` fields too long to be kept, by the limit Save itself has for each. */
export function tooLongNow(
  review: ImportReview,
  get: Fields,
  typed: Readonly<Record<string, string>>,
): ProblemsByField {
  const long = notKept(typed);
  if (Object.keys(long).length === 0) return long;
  const read = readSave(review, get);
  const found = "problems" in read ? read.problems : {};
  return Object.fromEntries(Object.entries(long).map(([name, at]) => [name, found[name] ?? at]));
}
