// Reads the forms of My profile, on the computer's page and on a phone, into what the main process
// takes, and names what is missing.
import { LINE_MAX, LINES_MAX } from "./preferences.ts";
import {
  type CertificationInput,
  type ContactInput,
  ENTRY_TEXT_MAX,
  type EntryInput,
  type JobInput,
  type JobWorkInput,
  WORK_TEXT_MAX,
  type StudyInput,
} from "./profile-inputs.ts";

/** A form's field by its name, as text. A field the form lacks reads as empty. */
export type Fields = (name: string) => string;

/** What is wrong with one field. The form shows each in the person's language. */
export type Problem =
  | "required"
  | "year"
  | "toMissing"
  | "toBeforeFrom"
  | "tooLong"
  | "line"
  | "amount"
  | "tooLow"
  | "currency"
  | "lines";

export type Read<I, K extends string> =
  | { readonly input: I }
  | { readonly problems: Partial<Record<K, Problem>> };

// A line ends where the main process ends a bullet, at a carriage return alone too.
export const linesOf = (text: string): string[] =>
  text
    .split(/\r\n?|\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");

// A person writing Arabic separates a list with "،" as often as with ",".
export const skillsOf = (text: string): string[] =>
  text
    .split(/[,،]/)
    .map((skill) => skill.trim())
    .filter((skill) => skill !== "");

/** Arabic-Indic and Persian digits as Latin ones, so a number typed in either is read. */
export function latinDigits(text: string): string {
  return text.replaceAll(/[٠-٩۰-۹]/g, (digit) => String((digit.codePointAt(0) ?? 0) % 16));
}

export const isYear = (text: string): boolean => /^\d{4}$/.test(text);

/** Whether a list has more lines, or a longer one, than a form may send. */
export const tooMuch = (lines: readonly string[]): boolean =>
  lines.length > LINES_MAX || lines.some((line) => line.length > LINE_MAX);

/** What is wrong with the length of a fact of one line, or of a list. */
function lengthProblem(value: string | readonly string[]): Problem | undefined {
  if (typeof value === "string") return value.length > LINE_MAX ? "line" : undefined;
  return tooMuch(value) ? "lines" : undefined;
}

/** What is wrong with a fact of one line that the person has to give. */
const namedProblem = (value: string): Problem | undefined =>
  value === "" ? "required" : lengthProblem(value);

function done<I, K extends string>(input: I, problems: Partial<Record<K, Problem>>): Read<I, K> {
  return Object.keys(problems).length === 0 ? { input } : { problems };
}

const SHORT_FACTS = ["headline", "email", "phone", "place", "notice"] as const;
const LISTED_FACTS = ["links", "rightToWork", "languages"] as const;

export function readContact(get: Fields): Read<ContactInput, keyof ContactInput> {
  const input = {
    name: get("name").trim(),
    headline: get("headline").trim(),
    email: get("email").trim(),
    phone: get("phone").trim(),
    place: get("place").trim(),
    notice: get("notice").trim(),
    links: linesOf(get("links")),
    rightToWork: linesOf(get("rightToWork")),
    languages: linesOf(get("languages")),
  };
  const problems: Partial<Record<keyof ContactInput, Problem>> = {};
  const unnamed = namedProblem(input.name);
  if (unnamed !== undefined) problems.name = unnamed;
  for (const fact of [...SHORT_FACTS, ...LISTED_FACTS]) {
    const wrong = lengthProblem(input[fact]);
    if (wrong !== undefined) problems[fact] = wrong;
  }
  return done(input, problems);
}

type JobField = "company" | "role" | "from" | "to";

function endProblem(from: string, to: string | null): Problem | undefined {
  if (to === null) return undefined;
  if (to === "") return "toMissing";
  if (!isYear(to)) return "year";
  return isYear(from) && to < from ? "toBeforeFrom" : undefined;
}

/** Reads the job form, for a new job or for the job with `jobId`. */
export function readJob(get: Fields, jobId: string | null): Read<JobInput, JobField> {
  const company = get("company").trim();
  const role = get("role").trim();
  const from = latinDigits(get("from").trim());
  const to = get("current") === "on" ? null : latinDigits(get("to").trim());
  const problems: Partial<Record<JobField, Problem>> = {};
  const [noCompany, noRole] = [company, role].map(namedProblem);
  if (noCompany !== undefined) problems.company = noCompany;
  if (noRole !== undefined) problems.role = noRole;
  // A job saved before may have no start year, since an import keeps only what a CV says.
  const unknown = jobId !== null && from === "";
  if (!unknown && !isYear(from)) problems.from = "year";
  const end = endProblem(from, to);
  if (end !== undefined) problems.to = end;
  const rest = { company, role, to: to === "" ? null : to };
  return done(
    jobId === null ? { jobId, from, ...rest } : { jobId, from: unknown ? null : from, ...rest },
    problems,
  );
}

/**
 * Which entry the form changes: a new one under the job, or the one with `entryId`, which an
 * import may have saved under no job.
 */
export type EntryPlace =
  | { readonly jobId: string; readonly entryId: string | null }
  | { readonly jobId: null; readonly entryId: string };

/** A list of skills as a form shows it, with commas in every language. */
export const skillsText = (skills: readonly string[]): string => skills.join(", ");

const whole = (skills: readonly string[]): string[] =>
  skills.map((skill) => skill.trim()).filter((skill) => skill !== "");

const onOneLine = (text: string): string => text.replaceAll(/[\r\n]/g, "").trim();

/**
 * The skills a form sends. Left as shown, they stay as held, so one with a comma stays one. A
 * one-line field shows a skill without its line breaks, and a space at either end is no change.
 */
export function skillsKept(typed: string, held: readonly string[]): string[] {
  return onOneLine(typed) === onOneLine(skillsText(held)) ? whole(held) : skillsOf(typed);
}

/** Reads the entry form. `held` is the skills of the entry it edits, and none for a new one. */
export function readEntry(
  get: Fields,
  place: EntryPlace,
  held: readonly string[] = [],
): Read<EntryInput, "name" | "text" | "skills"> {
  const input = {
    ...place,
    name: get("name").trim(),
    text: get("text").trim(),
    skills: skillsKept(get("skills"), held),
    useInCvs: get("use") === "on",
  };
  const problems: Partial<Record<"name" | "text" | "skills", Problem>> = {};
  const unnamed = namedProblem(input.name);
  if (unnamed !== undefined) problems.name = unnamed;
  if (input.text.length > ENTRY_TEXT_MAX) problems.text = "tooLong";
  if (tooMuch(input.skills)) problems.skills = "lines";
  return done(input, problems);
}

interface WithWork {
  readonly id: string;
  readonly work?: { readonly skills: readonly string[] };
}

/** Reads the form of the lines and skills kept on `job`. */
export function readWork(get: Fields, job: WithWork): Read<JobWorkInput, "text" | "skills"> {
  const skills = skillsKept(get("skills"), job.work?.skills ?? []);
  const input = { jobId: job.id, text: get("text").trim(), skills };
  const problems: Partial<Record<"text" | "skills", Problem>> = {};
  if (input.text.length > WORK_TEXT_MAX) problems.text = "tooLong";
  if (tooMuch(skills)) problems.skills = "lines";
  return done(input, problems);
}

/** A year the person may leave out: null when empty, or the problem when it is not a year. */
function optionalYear(
  text: string,
): { readonly year: string | null } | { readonly problem: Problem } {
  const year = latinDigits(text.trim());
  if (year === "") return { year: null };
  return isYear(year) ? { year } : { problem: "year" };
}

type StudyField = "what" | "where" | "from" | "to";

/** Reads the education form. Either year may be left out, as a CV often gives only the last. */
export function readStudy(get: Fields, studyId: string | null): Read<StudyInput, StudyField> {
  const what = get("what").trim();
  const where = get("where").trim();
  const from = optionalYear(get("from"));
  const to = optionalYear(get("to"));
  const problems: Partial<Record<StudyField, Problem>> = {};
  const [noWhat, noWhere] = [what, where].map(namedProblem);
  if (noWhat !== undefined) problems.what = noWhat;
  if (noWhere !== undefined) problems.where = noWhere;
  if ("problem" in from) problems.from = from.problem;
  if ("problem" in to) problems.to = to.problem;
  else if ("year" in from && from.year !== null && to.year !== null && to.year < from.year)
    problems.to = "toBeforeFrom";
  const years = { from: "year" in from ? from.year : null, to: "year" in to ? to.year : null };
  return done({ studyId, what, where, ...years }, problems);
}

type CertificationField = "name" | "issuer" | "year";

export function readCertification(
  get: Fields,
  certificationId: string | null,
): Read<CertificationInput, CertificationField> {
  const name = get("name").trim();
  const year = optionalYear(get("year"));
  const problems: Partial<Record<CertificationField, Problem>> = {};
  const input = { certificationId, name, issuer: get("issuer").trim() };
  const [unnamed, longIssuer] = [namedProblem(name), lengthProblem(input.issuer)];
  if (unnamed !== undefined) problems.name = unnamed;
  if (longIssuer !== undefined) problems.issuer = longIssuer;
  if ("problem" in year) problems.year = year.problem;
  return done({ ...input, year: "year" in year ? year.year : null }, problems);
}
