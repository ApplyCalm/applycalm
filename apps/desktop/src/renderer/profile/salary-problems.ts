// What the salary's fields still say of the last Save once the person changed one of them.
import type { PreferenceField } from "@applycalm/core/preference-form";
import type { Problem } from "@applycalm/core/profile-forms";

type Problems = Partial<Record<PreferenceField, Problem>>;
export type Amount = "salaryLow" | "salaryHigh";

interface SalaryNow {
  /** What each amount holds now. */
  readonly amounts: Readonly<Record<Amount, string>>;
  /** The amounts changed since the Save that found the problems. */
  readonly changed: ReadonlySet<Amount>;
}

/** The problems that still hold. "Too low" compares both amounts, and a currency needs one. */
export function salaryProblems(
  found: Problems,
  { amounts, changed }: SalaryNow,
): Readonly<Record<Amount | "currency", Problem | undefined>> {
  const amount = (field: Amount) =>
    changed.has(field) || (found[field] === "tooLow" && changed.size > 0)
      ? undefined
      : found[field];
  const empty = amounts.salaryLow.trim() === "" && amounts.salaryHigh.trim() === "";
  return {
    salaryLow: amount("salaryLow"),
    salaryHigh: amount("salaryHigh"),
    currency: empty ? undefined : found.currency,
  };
}
