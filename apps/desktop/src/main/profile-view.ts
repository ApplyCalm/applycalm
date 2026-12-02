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

/** The kinds of row My profile shows as a job's entries. */
const isWork = (row: StoredEntry): boolean => row.type === "project" || row.type === "achievement";

/**
 * What My profile shows. An entry belongs to the job it was saved under, by the job's id, as the
 * owner chose on 2026-12-02, and keeps the order it was added in.
 */
export function profileView(
  saved: StoredProfile | undefined,
  rows: readonly StoredEntry[],
): Profile {
  const roles = rows.filter((row) => row.type === "role");
  const work = rows.filter(isWork).toSorted((a, b) => a.id - b.id);
  const jobs = roles.map((role) =>
    jobOf(role, work.filter((row) => row.roleId === role.id).map(entryOf)),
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
  roleId: null,
});

// My profile shows an entry's bullets one to a line, so each line the form sends is a bullet.
const bulletsOf = (text: string): string[] => text.split("\n").filter((line) => line.trim() !== "");

/** An entry is a project row under its job, with each line of its text a bullet. */
export const workEntry = (input: EntryInput, job: StoredEntry): Row => ({
  type: "project",
  org: job.org,
  title: input.name,
  startDate: null,
  endDate: null,
  bullets: bulletsOf(input.text),
  skills: input.skills,
  useInCvs: input.useInCvs,
  roleId: job.id,
});

/** An entry changed in the form. It keeps its kind, company and dates, which the form does not show. */
export function editedEntry(input: EntryInput, before: StoredEntry): Row {
  const { id: _id, ...kept } = before;
  return {
    ...kept,
    title: input.name,
    // Text sent back as shown keeps the bullets, even one an older version saved with a line break.
    bullets:
      input.text === before.bullets.join("\n").trim() ? before.bullets : bulletsOf(input.text),
    skills: input.skills,
    useInCvs: input.useInCvs,
  };
}

/**
 * The job an entry form names, and the entry it edits: one saved under that job, or none for a new
 * entry. Answers with the id the profile does not hold when either is not there.
 */
export function entryToSave(
  rows: readonly StoredEntry[],
  ids: Pick<EntryInput, "jobId" | "entryId">,
):
  | { readonly job: StoredEntry; readonly before: StoredEntry | undefined }
  | { readonly missing: string } {
  const job = rows.find((row) => row.type === "role" && String(row.id) === ids.jobId);
  if (job === undefined) return { missing: ids.jobId };
  if (ids.entryId === null) return { job, before: undefined };
  const before = rows.find(
    (row) => isWork(row) && String(row.id) === ids.entryId && row.roleId === job.id,
  );
  return before === undefined ? { missing: ids.entryId } : { job, before };
}
