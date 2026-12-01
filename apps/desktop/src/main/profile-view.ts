// Turns the profile's rows into what My profile shows, and its forms into rows (ARCHITECTURE §6.2).
import type {
  Entry as Row,
  Profile as Stored,
  StoredEntry,
  StoredProfile,
} from "@applycalm/core/profile";
import type {
  Contact,
  ContactInput,
  Entry,
  EntryInput,
  Job,
  JobInput,
  Profile,
  Study,
} from "../shared/profile.ts";

const yearOf = (date: string | null): number | undefined =>
  date === null ? undefined : Number(date.slice(0, 4));

const known = (value: string | null): string | undefined =>
  value === null || value === "" ? undefined : value;

function contactOf(profile: StoredProfile): Contact {
  const facts = {
    headline: known(profile.headline),
    email: known(profile.email),
    phone: known(profile.phone),
    place: known(profile.location),
    notice: known(profile.notice),
  };
  return {
    name: profile.fullName,
    ...Object.fromEntries(Object.entries(facts).filter(([, value]) => value !== undefined)),
    links: profile.links,
    rightToWork: profile.workAuthorization,
    languages: profile.languages,
  };
}

const entryOf = (row: StoredEntry): Entry => ({
  id: String(row.id),
  name: row.title,
  text: row.bullets.join("\n"),
  skills: row.skills,
  useInCvs: row.useInCvs,
});

function jobOf(role: StoredEntry, entries: readonly Entry[]): Job {
  const years = { from: yearOf(role.startDate), to: yearOf(role.endDate) };
  return {
    id: String(role.id),
    company: role.org,
    role: role.title,
    ...Object.fromEntries(Object.entries(years).filter(([, year]) => year !== undefined)),
    entries,
  };
}

function studiesOf(rows: readonly StoredEntry[]): Study[] {
  return rows.flatMap((row) => {
    const from = yearOf(row.startDate);
    const to = yearOf(row.endDate);
    if (row.type !== "education" || from === undefined || to === undefined) return [];
    return [{ what: row.title, where: row.org, from, to }];
  });
}

/**
 * What My profile shows. An entry belongs to the latest job at its company, as the owner chose
 * on 2026-12-02, and keeps the order it was added in.
 */
export function profileView(
  saved: StoredProfile | undefined,
  rows: readonly StoredEntry[],
): Profile {
  const roles = rows.filter((row) => row.type === "role");
  const work = rows
    .filter((row) => row.type === "project" || row.type === "achievement")
    .toSorted((a, b) => a.id - b.id);
  const owner = (row: StoredEntry) => roles.find((role) => role.org === row.org);
  const jobs = roles.map((role) =>
    jobOf(role, work.filter((row) => owner(row) === role).map(entryOf)),
  );
  const skills = [...new Set(rows.flatMap((row) => row.skills))];
  const view = { jobs, studies: studiesOf(rows), skills };
  return saved === undefined ? view : { contact: contactOf(saved), ...view };
}

const orNull = (value: string): string | null => (value === "" ? null : value);

/** The profile to save from the contact facts form. It keeps the preferences saved before. */
export function storedProfile(input: ContactInput, before: StoredProfile | undefined): Stored {
  return {
    fullName: input.name,
    headline: orNull(input.headline),
    notice: orNull(input.notice),
    languages: input.languages,
    email: orNull(input.email),
    phone: orNull(input.phone),
    location: orNull(input.place),
    links: input.links,
    workAuthorization: input.rightToWork,
    preferences: before?.preferences ?? {},
  };
}

/** A job is a role row: the company, the role and its years. */
export const roleEntry = (input: JobInput): Row => ({
  type: "role",
  org: input.company,
  title: input.role,
  startDate: input.from,
  endDate: input.to,
  bullets: [],
  skills: [],
  useInCvs: true,
});

/** An entry is a project row under its job's company, with its text as its one bullet. */
export const workEntry = (input: EntryInput, job: StoredEntry): Row => ({
  type: "project",
  org: job.org,
  title: input.name,
  startDate: null,
  endDate: null,
  bullets: input.text === "" ? [] : [input.text],
  skills: input.skills,
  useInCvs: input.useInCvs,
});

/** An entry changed in the form. It keeps its kind, company and dates, which the form does not show. */
export function editedEntry(input: EntryInput, before: StoredEntry): Row {
  const { id: _id, ...kept } = before;
  return {
    ...kept,
    title: input.name,
    bullets: input.text === "" ? [] : [input.text],
    skills: input.skills,
    useInCvs: input.useInCvs,
  };
}
