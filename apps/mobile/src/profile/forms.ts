// The forms of My profile on the phone: what each one asks the computer for, the fields it opens with
// and what its save sends. A field is a text by its name, and a box that is ticked says "on", so the
// readers of the desktop's own forms (core's profile-forms.ts) read these too.
import type { CallName } from "@applycalm/core/phone-link/messages";
import {
  type Named,
  PhoneProfile,
  PhoneProfileRow as Row,
  type PhoneProfileRow,
} from "@applycalm/core/phone-link/profile";
import { readPreferences } from "@applycalm/core/preference-form";
import { LINE_MAX, LINES_MAX } from "@applycalm/core/preferences";
import {
  type Problem,
  type Read,
  readCertification,
  readContact,
  readEntry,
  readJob,
  readStudy,
  readWork,
  skillsText,
} from "@applycalm/core/profile-forms";
import { Option, Schema } from "effect";

/** Which form it is: of a part, or of one row, or of a new row without an id. */
export type FormOf =
  | { readonly kind: "contact" }
  | { readonly kind: "preferences" }
  | { readonly kind: "job"; readonly id: string | null }
  | { readonly kind: "study"; readonly id: string | null }
  | { readonly kind: "certification"; readonly id: string | null }
  /** The lines and skills an import kept on a job itself. */
  | { readonly kind: "work"; readonly id: string }
  | { readonly kind: "entry"; readonly id: string }
  /** A new entry under the job `job`. */
  | { readonly kind: "entry"; readonly id: null; readonly job: string };

export type Fields = Readonly<Record<string, string>>;

/** What a removal takes with it, which the question before it names. */
export interface Removal {
  readonly mark: string;
  readonly name: string;
  /** The company of a job. */
  readonly company?: string;
  readonly entries: readonly Named[];
  readonly cvs: readonly Named[];
}

/** What the computer has of the form's part or row. */
export interface FormBase {
  readonly fields: Fields;
  /** Names it for the save. A new row has none. */
  readonly mark?: string;
  /** The skills as they are held, one of which can have a comma. */
  readonly skills: readonly string[];
  /** The job over an entry, or the company alone. */
  readonly owner?: { readonly job: string | null; readonly names: readonly string[] };
  readonly removal?: Removal;
  /** The rows of a new one's kind that are there, by id and name. */
  readonly there: ReadonlyMap<string, string>;
}

export const isNew = (of: FormOf): boolean => "id" in of && of.id === null;

/** The call that gives the form what it opens with. */
export function readOf(of: FormOf): readonly [CallName, string?] {
  return "id" in of && of.id !== null ? ["profileRow", of.id] : ["getProfile"];
}

const SAVES = {
  contact: "saveContact",
  preferences: "savePreferences",
  job: "saveJob",
  work: "saveJobWork",
  entry: "saveEntry",
  study: "saveStudy",
  certification: "saveCertification",
} as const satisfies Record<FormOf["kind"], CallName>;
export const saveCallOf = ({ kind }: FormOf): CallName => SAVES[kind];

const box = (ticked: boolean): string => (ticked ? "on" : "");
const number = (value: number | undefined): string => (value === undefined ? "" : String(value));
/** A text as a phone's field holds it, whose lines end one way. */
const lined = (text: string): string => text.replaceAll(/\r\n?/g, "\n");

/** Two names as one, for finding a new row again by what it says. */
const both = (...names: readonly string[]): string => JSON.stringify(names);

function contactBase({ contact, marks }: PhoneProfile): FormBase {
  const facts = contact ?? { name: "", links: [], rightToWork: [], languages: [] };
  const { name, links, rightToWork, languages } = facts;
  const {
    headline = "",
    email = "",
    phone = "",
    place = "",
    notice = "",
  }: Partial<typeof facts> = facts;
  return {
    fields: {
      name,
      headline,
      email,
      phone,
      place,
      notice,
      links: links.join("\n"),
      rightToWork: rightToWork.join("\n"),
      languages: languages.join("\n"),
    },
    mark: marks.contact,
    skills: [],
    there: new Map(),
  };
}

function preferencesBase({ preferences, marks }: PhoneProfile): FormBase {
  const { roles = [], places = [], remote = false, salary } = preferences ?? {};
  return {
    fields: {
      roles: roles.join("\n"),
      places: places.join("\n"),
      remote: box(remote),
      salaryLow: number(salary?.low),
      salaryHigh: number(salary?.high),
      currency: salary?.currency ?? "",
      salaryPer: salary?.per ?? "year",
    },
    mark: marks.preferences,
    skills: [],
    there: new Map(),
  };
}

const NEW = {
  job: { company: "", role: "", from: "", to: "", current: "" },
  entry: { name: "", text: "", skills: "", use: "on" },
  study: { what: "", where: "", from: "", to: "" },
  certification: { name: "", issuer: "", year: "" },
} as const;

type Rows = readonly (readonly [id: string, name: string])[];
const empty = (kind: keyof typeof NEW, rows: Rows): FormBase => ({
  fields: NEW[kind],
  skills: [],
  there: new Map(rows),
});

/** What a new row opens with, or null when the job it goes under is not there any more. */
function newBase(of: FormOf, all: PhoneProfile): FormBase | null {
  if (of.kind === "job")
    return empty(
      "job",
      all.jobs.map(({ id, company, role }) => [id, both(company, role)]),
    );
  if (of.kind === "study")
    return empty(
      "study",
      all.studies.map(({ id, what, where }) => [id, both(what, where)]),
    );
  if (of.kind === "certification")
    return empty(
      "certification",
      all.certifications.map(({ id, name }) => [id, both(name)]),
    );
  const job = "job" in of ? all.jobs.find(({ id }) => id === of.job) : undefined;
  if (job === undefined) return null;
  return {
    ...empty(
      "entry",
      job.entries.map(({ id, name }) => [id, both(name)]),
    ),
    owner: { job: job.id, names: [job.company, job.role] },
  };
}

/** The name `fields` give a new row, as `there` has the others. */
function calledNow({ kind }: FormOf, get: (name: string) => string): string {
  const named = (name: string) => get(name).trim();
  if (kind === "job") return both(named("company"), named("role"));
  if (kind === "study") return both(named("what"), named("where"));
  return both(named("name"));
}

function fieldsOf(row: PhoneProfileRow, work: boolean): Fields {
  if (row.kind === "study")
    return { what: row.what, where: row.where, from: number(row.from), to: number(row.to) };
  if (row.kind === "certification")
    return { name: row.name, issuer: row.issuer, year: number(row.year) };
  const words = { text: lined(row.text), skills: skillsText(row.skills) };
  if (row.kind === "entry") return { name: row.name, ...words, use: box(row.useInCvs) };
  if (work) return words;
  const { company, role, from, to } = row;
  return { company, role, from: number(from), to: number(to), current: box(to === undefined) };
}

/** What a removal of `row` names. */
function removalOf(row: PhoneProfileRow): Removal {
  const { mark, cvs } = row.removal;
  if (row.kind === "job")
    return { mark, cvs, name: row.role, company: row.company, entries: row.entries };
  return { mark, cvs, name: row.kind === "study" ? row.what : row.name, entries: [] };
}

function rowBase({ kind }: FormOf, row: PhoneProfileRow): FormBase | null {
  // A row's number is never another kind's, so this only guards the form.
  if (row.kind !== (kind === "work" ? "job" : kind)) return null;
  const base = {
    fields: fieldsOf(row, kind === "work"),
    mark: row.mark,
    skills: "skills" in row ? row.skills : [],
    there: new Map<string, string>(),
  };
  if (kind === "work" && row.kind === "job")
    return { ...base, owner: { job: row.id, names: [row.company, row.role] } };
  if (row.kind !== "entry") return { ...base, removal: removalOf(row) };
  const { job, company } = row;
  const names = [company, ...(job === null ? [] : [job.role])];
  return { ...base, owner: { job: job && job.id, names }, removal: removalOf(row) };
}

const asProfile = Schema.decodeUnknownOption(PhoneProfile);
const asRow = Schema.decodeUnknownOption(Row);

/** What the form opens with from the computer's answer to its read: null when that is not there any
 * more, and none when this app does not understand it. */
export function baseOf(of: FormOf, value: unknown): Option.Option<FormBase | null> {
  if (readOf(of)[0] === "profileRow")
    return Option.map(asRow(value), (row) => row && rowBase(of, row));
  return Option.map(asProfile(value), (all) => {
    if (of.kind === "contact") return contactBase(all);
    if (of.kind === "preferences") return preferencesBase(all);
    return newBase(of, all);
  });
}

function readFields(
  of: FormOf,
  base: FormBase,
  get: (name: string) => string,
): Read<{ readonly [name: string]: Schema.Json }, string> {
  if (of.kind === "contact") return readContact(get);
  if (of.kind === "preferences") return readPreferences(get);
  if (of.kind === "job") return readJob(get, of.id);
  if (of.kind === "study") return readStudy(get, of.id);
  if (of.kind === "certification") return readCertification(get, of.id);
  if (of.kind === "work") return readWork(get, { id: of.id, work: base });
  const job = base.owner?.job ?? null;
  if (job !== null) return readEntry(get, { jobId: job, entryId: of.id }, base.skills);
  if (of.id === null) throw new Error("A new entry has its job.");
  return readEntry(get, { jobId: null, entryId: of.id }, base.skills);
}

/** The lists the computer would refuse, for a line that is too long or too many of them. */
const tooMuch = (input: Readonly<Record<string, unknown>>): Partial<Record<string, Problem>> =>
  Object.fromEntries(
    Object.entries(input).flatMap(([name, lines]) =>
      Array.isArray(lines) &&
      (lines.length > LINES_MAX || lines.some((line) => String(line).length > LINE_MAX))
        ? [[name, "lines" as const]]
        : [],
    ),
  );

export type FormRead = Read<{ readonly [name: string]: Schema.Json }, string>;

/** What `fields` say, or what keeps them from being saved. */
export function readForm(of: FormOf, base: FormBase, fields: Fields): FormRead {
  const read = readFields(of, base, (name) => fields[name] ?? "");
  if ("problems" in read) return read;
  const problems = tooMuch(read.input);
  return Object.keys(problems).length === 0 ? read : { problems };
}

/** What the computer makes of a form: it keeps no empty line and no skill twice. */
function asKept(of: FormOf, base: FormBase, fields: Fields): string {
  const read = readForm(of, base, fields);
  if ("problems" in read) return "";
  const { text, skills, ...rest } = read.input;
  const lines =
    typeof text === "string" ? text.split("\n").filter((line) => line.trim() !== "") : [];
  return JSON.stringify([rest, lines, Array.isArray(skills) ? [...new Set(skills)] : []]);
}

interface Sent {
  readonly base: FormBase;
  readonly fields: Fields;
}

/** Whether `now`, a row or a part of the profile, says all that a save of `fields` leaves. */
export const isKept = (of: FormOf, { base, fields }: Sent, now: FormBase): boolean =>
  asKept(of, base, fields) === asKept(of, now, now.fields);

/** The rows of `now` that a save of a new one may have made: those of its name that were not there as
 * its form opened. */
export function maybeIt(of: FormOf, { base, fields }: Sent, now: FormBase): readonly string[] {
  const name = calledNow(of, (field) => fields[field] ?? "");
  return [...now.there].flatMap(([id, called]) =>
    called === name && !base.there.has(id) ? [id] : [],
  );
}

/** The form that adds the row of `of` as a new one, once that is gone. An entry needs its job, and a
 * job's own lines are no row. */
export function newOf(of: FormOf, base: FormBase): FormOf | undefined {
  if (of.kind === "job" || of.kind === "study" || of.kind === "certification")
    return { kind: of.kind, id: null };
  const job = base.owner?.job ?? null;
  return of.kind === "entry" && job !== null ? { kind: "entry", id: null, job } : undefined;
}
