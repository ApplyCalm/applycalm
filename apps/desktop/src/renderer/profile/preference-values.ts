// Reads the fields of what the person looks for, on My profile and wherever else they stand.
import { LINE_MAX, LINES_MAX, type Preferences } from "@applycalm/core/preferences";
import { type Fields, latinDigits, linesOf, type Problem, type Read } from "./form-values.ts";

export type PreferenceField = "roles" | "places" | "salaryLow" | "salaryHigh" | "currency";

// A separator stands before three digits at the end, so "3500,00" is never read as 350,000.
// India writes 12,00,000, so an earlier group may have two.
const GROUPED = /^\d{1,3}(?:[\s,،٬'’]\d{2,3})*[\s,،٬'’]\d{3}$/;

/**
 * An amount as a person writes it, its thousands parted by a comma, a space or an apostrophe:
 * null when empty, undefined when it is not a whole number.
 */
function amountOf(text: string): number | null | undefined {
  const written = latinDigits(text).trim();
  if (written === "") return null;
  const digits = GROUPED.test(written) ? written.replaceAll(/\D/g, "") : written;
  return /^\d{1,12}$/.test(digits) ? Number(digits) : undefined;
}

function amountProblems(
  low: number | null | undefined,
  high: number | null | undefined,
): Partial<Record<PreferenceField, Problem>> {
  const problems: Partial<Record<PreferenceField, Problem>> = {};
  if (low === undefined) problems.salaryLow = "amount";
  if (high === undefined) problems.salaryHigh = "amount";
  else if (typeof low === "number" && high !== null && high < low) problems.salaryHigh = "tooLow";
  return problems;
}

const tooMuch = (lines: readonly string[]): boolean =>
  lines.length > LINES_MAX || lines.some((line) => line.length > LINE_MAX);

/** Reads the fields `PreferenceFields` draws. A salary needs one end and its currency. */
export function readPreferences(get: Fields): Read<Preferences, PreferenceField> {
  const roles = linesOf(get("roles"));
  const places = linesOf(get("places"));
  const low = amountOf(get("salaryLow"));
  const high = amountOf(get("salaryHigh"));
  const currency = get("currency");
  const problems = amountProblems(low, high);
  if (tooMuch(roles)) problems.roles = "lines";
  if (tooMuch(places)) problems.places = "lines";
  const given = low !== null || high !== null;
  if (given && currency === "") problems.currency = "currency";
  if (Object.keys(problems).length > 0) return { problems };
  const input = { roles, places, remote: get("remote") === "on" };
  if (!given) return { input };
  const salary = {
    ...(typeof low === "number" ? { low } : {}),
    ...(typeof high === "number" ? { high } : {}),
    currency,
    per: get("salaryPer") === "month" ? ("month" as const) : ("year" as const),
  };
  return { input: { ...input, salary } };
}
