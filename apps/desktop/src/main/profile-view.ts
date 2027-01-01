// Turns the profile's rows into what My profile shows, and its forms into rows (ARCHITECTURE §6.2).
import type { StoredCv } from "@applycalm/core/cvs";
import { preferencesOf, withPreferences } from "@applycalm/core/preferences";
import type {
  Entry as Row,
  Profile as Stored,
  StoredEntry,
  StoredProfile,
} from "@applycalm/core/profile";
import type {
  Certification,
  Contact,
  Entry,
  Job,
  OtherEntry,
  Profile,
  SetupFacts,
  Study,
} from "../shared/profile.ts";
import type {
  CertificationInput,
  ContactInput,
  EntryInput,
  JobInput,
  JobWorkInput,
  StudyInput,
} from "@applycalm/core/profile-inputs";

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
  // A skill typed twice shows once, as the profile's list of skills shows it.
  skills: [...new Set(row.skills)],
  useInCvs: row.useInCvs,
});

function jobOf(role: StoredEntry, entries: readonly Entry[]): Job {
  // An import keeps on the job the lines a CV gives under it (ARCHITECTURE §7).
  const own = role.bullets.some((line) => line.trim() !== "") || role.skills.length > 0;
  return {
    id: String(role.id),
    company: role.org,
    role: role.title,
    ...knownYears({ from: yearOf(role.startDate), to: yearOf(role.endDate) }),
    ...(own ? { work: { text: role.bullets.join("\n"), skills: [...new Set(role.skills)] } } : {}),
    entries,
  };
}

/** The years that are known, as a view's optional keys want them. */
const knownYears = (years: Record<string, number | undefined>) =>
  Object.fromEntries(Object.entries(years).filter(([, year]) => year !== undefined));

const studyOf = (row: StoredEntry): Study => ({
  id: String(row.id),
  what: row.title,
  where: row.org,
  ...knownYears({ from: yearOf(row.startDate), to: yearOf(row.endDate) }),
});

// A certification has one date, and an import may have written it as the start.
const certificationOf = (row: StoredEntry): Certification => ({
  id: String(row.id),
  name: row.title,
  issuer: row.org,
  ...knownYears({ year: yearOf(row.endDate ?? row.startDate) }),
});

const otherOf = (row: StoredEntry): OtherEntry => ({ ...entryOf(row), company: row.org });

/** The kinds of row My profile shows as a job's entries. */
const isWork = (row: StoredEntry): boolean => row.type === "project" || row.type === "achievement";

/**
 * What My profile shows. An entry belongs to the job it was saved under, by the job's id, as the
 * owner chose on 2026-12-02, and keeps the order it was added in.
 */
export function profileView(
  saved: StoredProfile | undefined,
  rows: readonly StoredEntry[],
  cvs: readonly StoredCv[],
): Profile {
  const roles = rows.filter((row) => row.type === "role");
  const work = rows.filter(isWork).toSorted((a, b) => a.id - b.id);
  const jobs = roles.map((role) =>
    jobOf(role, work.filter((row) => row.roleId === role.id).map(entryOf)),
  );
  const view = {
    jobs,
    others: work.filter((row) => row.roleId === null).map(otherOf),
    studies: rows.filter((row) => row.type === "education").map(studyOf),
    certifications: rows.filter((row) => row.type === "certification").map(certificationOf),
    skills: [...new Set(rows.flatMap((row) => row.skills))],
    cvs: cvs.map((cv) => ({ id: String(cv.id), name: cv.name, rows: cv.entryIds.map(String) })),
  };
  if (saved === undefined) return view;
  const preferences = preferencesOf(saved.preferences);
  return {
    contact: contactOf(saved),
    ...(preferences === undefined ? {} : { preferences }),
    ...view,
  };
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

/** The profile with the set-up's Preferences in it, or none when nothing gives a name. */
export function storedSetupFacts(
  input: SetupFacts,
  before: StoredProfile | undefined,
): Stored | undefined {
  // The step asks for a name only without a profile. One made meanwhile gives way once the person says so.
  const fullName = input.name ?? before?.fullName;
  if (fullName === undefined) return undefined;
  return {
    ...(before ?? { headline: null, email: null, phone: null, links: [] }),
    fullName,
    location: orNull(input.place),
    notice: orNull(input.notice),
    workAuthorization: input.rightToWork,
    languages: input.languages,
    preferences: withPreferences(before?.preferences ?? {}, input.preferences),
  };
}

/** A job is a role row: the company, the role and its years. */
export const roleEntry = (input: Omit<JobInput, "jobId">): Row => ({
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
const bulletsOf = (text: string): string[] =>
  text.split(/\r\n?|\n/).filter((line) => line.trim() !== "");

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

// Text sent back as shown keeps the bullets, even one an older version saved with a line break.
// A text box gives every line break as "\n", so one written "\r\n" is compared as that.
const editedBullets = (text: string, before: StoredEntry): Row["bullets"] =>
  text === before.bullets.join("\n").replaceAll(/\r\n?/g, "\n").trim()
    ? before.bullets
    : bulletsOf(text);

/** An entry changed in the form. It keeps its kind, company and dates, which the form does not show. */
export function editedEntry(input: EntryInput, before: StoredEntry): Row {
  const { id: _id, ...kept } = before;
  return {
    ...kept,
    title: input.name,
    bullets: editedBullets(input.text, before),
    skills: input.skills,
    useInCvs: input.useInCvs,
  };
}

/** A job's own lines and skills changed in their form. The job keeps everything else. */
export function editedWork(input: JobWorkInput, before: StoredEntry): Row {
  const { id: _id, ...kept } = before;
  return { ...kept, bullets: editedBullets(input.text, before), skills: input.skills };
}

/** A row a form changes keeps what the form does not show: its bullets, skills and use in CVs. */
const keeping = (next: Row, before: StoredEntry): Row => ({
  ...next,
  bullets: before.bullets,
  skills: before.skills,
  useInCvs: before.useInCvs,
});

/** The date saved before, month and all, where the form sends back the year it showed of it. */
const keptDate = (year: string | null, before: string | null): string | null =>
  before?.slice(0, 4) === year ? before : year;

/** As `keeping`, for a row whose form shows the years of its two dates. */
const keepingMonths = (next: Row, before: StoredEntry): Row => ({
  ...keeping(next, before),
  startDate: keptDate(next.startDate, before.startDate),
  endDate: keptDate(next.endDate, before.endDate),
});

/** A job changed in its form. */
export const editedRole = (input: JobInput, before: StoredEntry): Row =>
  keepingMonths(roleEntry(input), before);

/** A study is an education row: the course in `title`, the school in `org`, and its years. */
export const studyEntry = (input: Omit<StudyInput, "studyId">): Row => ({
  type: "education",
  org: input.where,
  title: input.what,
  startDate: input.from,
  endDate: input.to,
  bullets: [],
  skills: [],
  useInCvs: true,
  roleId: null,
});

/** A certification keeps its one year as its end (ARCHITECTURE §6.2). */
export const certificationEntry = (input: Omit<CertificationInput, "certificationId">): Row => ({
  type: "certification",
  org: input.issuer,
  title: input.name,
  startDate: null,
  endDate: input.year,
  bullets: [],
  skills: [],
  useInCvs: true,
  roleId: null,
});

export const editedStudy = (input: StudyInput, before: StoredEntry): Row =>
  keepingMonths(studyEntry(input), before);

/** A certification changed in its form, which shows one year of the dates an import may give it. */
export function editedCertification(input: CertificationInput, before: StoredEntry): Row {
  const next = keeping(certificationEntry(input), before);
  const { startDate, endDate } = before;
  const shown = (endDate ?? startDate)?.slice(0, 4) ?? null;
  return shown === input.year ? { ...next, startDate, endDate } : next;
}

/** The row of this kind with this id, which a form changes. */
export const rowOf = (rows: readonly StoredEntry[], type: Row["type"], id: string) =>
  rows.find((row) => row.type === type && String(row.id) === id);

type EntryIds =
  | { readonly jobId: string; readonly entryId: string | null }
  | { readonly jobId: null; readonly entryId: string };

/**
 * The job an entry form names, and the entry it edits: one saved under that job, or none for a new
 * entry, or one saved under no job. Answers with the id the profile does not hold when either is
 * not there.
 */
export function entryToSave(
  rows: readonly StoredEntry[],
  ids: EntryIds,
):
  | { readonly job: StoredEntry; readonly before: StoredEntry | undefined }
  | { readonly job: undefined; readonly before: StoredEntry }
  | { readonly missing: string } {
  if (ids.jobId === null) {
    const { entryId } = ids;
    const before = rows.find(
      (row) => isWork(row) && String(row.id) === entryId && row.roleId === null,
    );
    return before === undefined ? { missing: entryId } : { job: undefined, before };
  }
  const job = rows.find((row) => row.type === "role" && String(row.id) === ids.jobId);
  if (job === undefined) return { missing: ids.jobId };
  if (ids.entryId === null) return { job, before: undefined };
  const before = rows.find(
    (row) => isWork(row) && String(row.id) === ids.entryId && row.roleId === job.id,
  );
  return before === undefined ? { missing: ids.entryId } : { job, before };
}
