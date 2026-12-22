// What the person looks for in a job (PRD, Journey A step 4). The profile keeps it as names and
// words (Questions 5), so the agent reads each under a name that says what it is.
import { Schema } from "effect";

/** The most characters of a role or a place, and the most of either. */
export const LINE_MAX = 200;
export const LINES_MAX = 50;
// Each is kept on a line of its own, so a line break inside one would make it two.
const Line = Schema.String.check(Schema.isMaxLength(LINE_MAX), Schema.isPattern(/^[^\r\n]*$/));
const Lines = Schema.Array(Line).check(Schema.isMaxLength(LINES_MAX));
const Amount = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 999_999_999_999 }));

/** A salary range. Either end may be left out, and one that is given has its currency. */
export const Salary = Schema.Struct({
  low: Schema.optionalKey(Amount),
  high: Schema.optionalKey(Amount),
  currency: Schema.String.check(Schema.isPattern(/^[A-Z]{3}$/)),
  per: Schema.Literals(["year", "month"]),
});
export type Salary = typeof Salary.Type;

export const Preferences = Schema.Struct({
  roles: Lines,
  /** Cities or countries, in the person's words. */
  places: Lines,
  /** The person would work remotely. */
  remote: Schema.Boolean,
  salary: Schema.optionalKey(Salary),
});
export type Preferences = typeof Preferences.Type;

/** The profile's names for them, as `ac_profile_get` gives them to the agent. */
type Kept = Readonly<Record<string, string>>;
const NAMES = [
  "targetRoles",
  "targetLocations",
  "remote",
  "salaryFrom",
  "salaryTo",
  "salaryCurrency",
  "salaryPer",
];

const linesOf = (kept: string | undefined): string[] =>
  (kept ?? "").split(/\r\n?|\n/).filter((line) => line !== "");

function salaryOf(kept: Kept): Salary | undefined {
  const { salaryFrom, salaryTo, salaryCurrency, salaryPer } = kept;
  if (salaryCurrency === undefined) return undefined;
  return {
    ...(salaryFrom === undefined ? {} : { low: Number(salaryFrom) }),
    ...(salaryTo === undefined ? {} : { high: Number(salaryTo) }),
    currency: salaryCurrency,
    per: salaryPer === "month" ? "month" : "year",
  };
}

/** The preferences the profile keeps, or undefined while the person gave none. */
export function preferencesOf(kept: Kept): Preferences | undefined {
  if (!NAMES.some((name) => kept[name] !== undefined)) return undefined;
  const salary = salaryOf(kept);
  return {
    roles: linesOf(kept["targetRoles"]),
    places: linesOf(kept["targetLocations"]),
    remote: kept["remote"] === "yes",
    ...(salary === undefined ? {} : { salary }),
  };
}

/** The profile's names and words with `given` in place of the preferences before it. */
export function withPreferences(kept: Kept, given: Preferences): Record<string, string> {
  const { roles, places, remote, salary } = given;
  const words = {
    targetRoles: roles.join("\n"),
    targetLocations: places.join("\n"),
    remote: remote ? "yes" : "",
    salaryFrom: salary?.low === undefined ? "" : String(salary.low),
    salaryTo: salary?.high === undefined ? "" : String(salary.high),
    salaryCurrency: salary?.currency ?? "",
    salaryPer: salary?.per ?? "",
  };
  const others = Object.entries(kept).filter(([name]) => !NAMES.includes(name));
  const set = Object.entries(words).filter(([, text]) => text !== "");
  return Object.fromEntries([...others, ...set]);
}

/** Notes on another preference, whose words a form's field may hold for another reason. */
const NOTES = new Set(["remote", "salaryCurrency", "salaryPer"]);

/** The facts a form's field may hold, one for each role and place. */
export const preferenceFacts = (kept: Kept): string[] =>
  Object.entries(kept).flatMap(([name, text]) => (NOTES.has(name) ? [] : linesOf(text)));
