// Reads My profile's forms into what the main process takes, and names what is missing.
import {
  type ContactInput,
  ENTRY_TEXT_MAX,
  type EntryInput,
  type JobInput,
} from "../../shared/profile.ts";

/** A form's field by its name, as text. A field the form lacks reads as empty. */
export type Fields = (name: string) => string;

/** What is wrong with one field. The form shows each in the person's language. */
export type Problem = "required" | "year" | "toMissing" | "toBeforeFrom" | "tooLong";

export type Read<I, K extends string> =
  | { readonly input: I }
  | { readonly problems: Partial<Record<K, Problem>> };

/** The form's fields. A file, which these forms never hold, reads as empty. */
export function fieldsOf(form: HTMLFormElement): Fields {
  const data = new FormData(form);
  return (name) => {
    const value = data.get(name);
    return typeof value === "string" ? value : "";
  };
}

export const linesOf = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");

// A person writing Arabic separates a list with "،" as often as with ",".
export const skillsOf = (text: string): string[] =>
  text
    .split(/[,،]/)
    .map((skill) => skill.trim())
    .filter((skill) => skill !== "");

/** Arabic-Indic and Persian digits as Latin ones, so a year typed in either is read. */
function latinDigits(text: string): string {
  return text.replaceAll(/[٠-٩۰-۹]/g, (digit) => String((digit.codePointAt(0) ?? 0) % 16));
}

const isYear = (text: string): boolean => /^\d{4}$/.test(text);

function done<I, K extends string>(input: I, problems: Partial<Record<K, Problem>>): Read<I, K> {
  return Object.keys(problems).length === 0 ? { input } : { problems };
}

export function readContact(get: Fields): Read<ContactInput, "name"> {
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
  return done(input, input.name === "" ? { name: "required" } : {});
}

type JobField = "company" | "role" | "from" | "to";

function endProblem(from: string, to: string | null): Problem | undefined {
  if (to === null) return undefined;
  if (to === "") return "toMissing";
  if (!isYear(to)) return "year";
  return isYear(from) && to < from ? "toBeforeFrom" : undefined;
}

export function readJob(get: Fields): Read<JobInput, JobField> {
  const company = get("company").trim();
  const role = get("role").trim();
  const from = latinDigits(get("from").trim());
  const to = get("current") === "on" ? null : latinDigits(get("to").trim());
  const problems: Partial<Record<JobField, Problem>> = {};
  if (company === "") problems.company = "required";
  if (role === "") problems.role = "required";
  if (!isYear(from)) problems.from = "year";
  const end = endProblem(from, to);
  if (end !== undefined) problems.to = end;
  return done({ company, role, from, to: to === "" ? null : to }, problems);
}

/** Which entry the form changes: a new one under the job, or the one with `entryId`. */
export interface EntryPlace {
  readonly jobId: string;
  readonly entryId: string | null;
}

export function readEntry(get: Fields, place: EntryPlace): Read<EntryInput, "name" | "text"> {
  const input = {
    ...place,
    name: get("name").trim(),
    text: get("text").trim(),
    skills: skillsOf(get("skills")),
    useInCvs: get("use") === "on",
  };
  const problems: Partial<Record<"name" | "text", Problem>> = {};
  if (input.name === "") problems.name = "required";
  if (input.text.length > ENTRY_TEXT_MAX) problems.text = "tooLong";
  return done(input, problems);
}
