// A stored CV as the print template takes it (ARCHITECTURE §7, step 4). The owner chose on
// 2026-12-02 that a CV prints as jobs with their entries, then education and certifications.
import type { StoredCv } from "@applycalm/core/cvs";
import { codeOfTag } from "@applycalm/core/languages";
import { cvSkills } from "@applycalm/core/cv-skills";
import type { StoredEntry, StoredProfile } from "@applycalm/core/profile";
import type { PrintableCv, PrintableEntry, PrintableSection } from "@applycalm/resume-engine/print";
import { templateOf } from "@applycalm/resume-engine/templates";
import type { i18n } from "i18next";
import { languageOfTag, SOURCE_LANGUAGE } from "../shared/languages.ts";
import { directionOf } from "../shared/settings.ts";
import { sheetIn } from "./cv-sheet-words.ts";

/** The words a printed CV carries, in the CV's own language. */
export interface CvWords {
  /** The heading of the summary, which the tailored CV's card shows and the page does not. */
  readonly summary: string;
  readonly experience: string;
  readonly education: string;
  readonly certifications: string;
  /** The heading of the projects and achievements saved under no job. */
  readonly otherEntries: string;
  readonly skills: string;
  readonly years: (from: string, to: string) => string;
  readonly toNow: (from: string) => string;
}

/**
 * The CV's words from its language's message file, from the table of the languages the app itself is
 * not in, or English's for a language in neither.
 */
export function cvWords(messages: i18n, language: string): CvWords {
  const own = languageOfTag(language);
  const sheet = own === undefined ? sheetIn(language) : undefined;
  if (sheet !== undefined) {
    const { years, toNow, ...headings } = sheet;
    return {
      ...headings,
      years: (from, to) => years.replace("{{from}}", from).replace("{{to}}", to),
      toNow: (from) => toNow.replace("{{from}}", from),
    };
  }
  const t = messages.getFixedT(own ?? SOURCE_LANGUAGE);
  return {
    summary: t("cvSheet.summary"),
    experience: t("cvSheet.experience"),
    education: t("cvSheet.education"),
    certifications: t("cvSheet.certifications"),
    otherEntries: t("cvSheet.otherEntries"),
    skills: t("cvSheet.skills"),
    years: (from, to) => t("cvSheet.years", { from, to }),
    toNow: (from) => t("cvSheet.toNow", { from }),
  };
}

const yearOf = (month: string | null): string | null => month?.slice(0, 4) ?? null;

/** An entry's years. A certification has one date, and a start with no end is still going. */
function datesOf(found: StoredEntry, words: CvWords): string {
  const from = yearOf(found.startDate);
  const to = yearOf(found.endDate);
  if (found.type === "certification") return to ?? from ?? "";
  if (from === null) return to ?? "";
  if (to === null) return words.toNow(from);
  return from === to ? from : words.years(from, to);
}

const printed = (found: StoredEntry, words: CvWords, bullets: readonly string[]) => ({
  title: found.title,
  org: found.org,
  dates: datesOf(found, words),
  bullets,
});

/** A project or an achievement, which belongs to a job or to none. */
const isWork = (found: StoredEntry): boolean =>
  found.type === "project" || found.type === "achievement";

/**
 * The name a project or an achievement under a job prints as its line, when it has none. One with
 * the job's own title only adds skills to it, and that title stands over the lines already.
 */
export function nameLine(found: StoredEntry, entries: readonly StoredEntry[]): readonly string[] {
  if (!isWork(found) || found.roleId === null || found.bullets.length > 0) return [];
  const job = entries.find(({ id }) => id === found.roleId);
  return job?.title === found.title ? [] : [found.title];
}

/** A project's or an achievement's lines under its job, or its name when it has none. */
const linesOf = (found: StoredEntry, entries: readonly StoredEntry[]): readonly string[] => [
  ...nameLine(found, entries),
  ...found.bullets,
];

/** The CV's entries in its order, each found in the profile, or a failure naming the first missing. */
function listed(cv: StoredCv, entries: readonly StoredEntry[]): StoredEntry[] {
  const byId = new Map(entries.map((found) => [found.id, found]));
  return cv.entryIds.map((id) => {
    const found = byId.get(id);
    if (found === undefined)
      throw new Error(`CV ${cv.id} lists entry ${id}, which the profile does not hold`);
    return found;
  });
}

/** Each job the CV shows, where it first appears, with its lines and then its entries' lines. */
function jobsOf(shown: readonly StoredEntry[], entries: readonly StoredEntry[], words: CvWords) {
  const jobs = new Map<number, StoredEntry[]>();
  for (const found of shown) {
    const roleId = found.type === "role" ? found.id : isWork(found) ? found.roleId : null;
    if (roleId !== null) jobs.set(roleId, [...(jobs.get(roleId) ?? []), found]);
  }
  return [...jobs].map(([roleId, under]) => {
    const role = entries.find((found) => found.id === roleId && found.type === "role");
    if (role === undefined) throw new Error(`Entry ${roleId} is no job the profile holds`);
    // The job's own lines come first, wherever the CV lists the job among its entries.
    const own = under.some((found) => found.id === roleId) ? role.bullets : [];
    const theirs = under
      .filter((found) => found.id !== roleId)
      .flatMap((found) => linesOf(found, entries));
    return printed(role, words, [...own, ...theirs]);
  });
}

const section = (heading: string, items: readonly PrintableEntry[]): PrintableSection[] =>
  items.length === 0 ? [] : [{ heading, entries: items }];

/** The CV as the print template takes it, from the profile it is built on. */
export function printableCv(
  cv: StoredCv,
  profile: StoredProfile | undefined,
  entries: readonly StoredEntry[],
  words: CvWords,
): PrintableCv {
  const shown = listed(cv, entries);
  const ofType = (type: StoredEntry["type"]) => shown.filter((found) => found.type === type);
  const unplaced = shown.filter((found) => isWork(found) && found.roleId === null);
  const code = codeOfTag(cv.language);
  const contact = [profile?.email, profile?.phone, profile?.location, ...(profile?.links ?? [])];
  return {
    template: templateOf(cv.template),
    language: cv.language,
    direction: code === undefined ? "ltr" : directionOf(code),
    name: profile?.fullName ?? "",
    title: cv.title,
    contact: contact.filter(
      (line): line is string => line !== null && line !== undefined && line !== "",
    ),
    summary: cv.summary,
    skillsHeading: words.skills,
    skills: cvSkills(cv.skillOrder, shown),
    sections: [
      ...section(words.experience, jobsOf(shown, entries, words)),
      ...section(
        words.education,
        ofType("education").map((found) => printed(found, words, found.bullets)),
      ),
      ...section(
        words.certifications,
        ofType("certification").map((found) => printed(found, words, found.bullets)),
      ),
      ...section(
        words.otherEntries,
        unplaced.map((found) => printed(found, words, found.bullets)),
      ),
    ],
  };
}
