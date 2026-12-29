// What each form of My profile shows, by its fields, and the mark of it. A save that found a newer one
// tells the person what that says (ARCHITECTURE §8).
import type { TFunction } from "i18next";
import type { Entry, Job, MarkedProfile, Profile } from "../../shared/profile.ts";
import type { Said } from "../Elsewhere.tsx";
import { type Locale, year } from "../format.ts";
import { skillsText } from "@applycalm/core/profile-forms";
import { salaryText } from "./salary-words.ts";

/** A form of My profile: of a part, of a job's own lines, or of a row. A new entry names its job. */
export type FormOf =
  | { readonly kind: "contact" | "preferences" | "setup" | "new" }
  | { readonly kind: "work" | "row"; readonly id: string }
  | { readonly kind: "newEntry"; readonly job: string };

/** What the page has of the profile. A preview page has no marks. */
export type ShownProfile = Profile & { readonly marks?: MarkedProfile["marks"] };

/** The mark a save of the form names, or none for what is new. */
export function markOf(of: FormOf, { marks }: ShownProfile): string | undefined {
  if (of.kind === "contact" || of.kind === "preferences" || of.kind === "setup")
    return marks?.[of.kind];
  return "id" in of ? marks?.rows[of.id]?.row : undefined;
}

interface Words {
  readonly t: TFunction;
  readonly locale: Locale;
}

function contactSays({ t }: Words, { contact }: Profile): readonly Said[] {
  return [
    [t("contact.name"), contact?.name ?? ""],
    [t("contact.headline"), contact?.headline ?? ""],
    [t("profile.email"), contact?.email ?? ""],
    [t("profile.phone"), contact?.phone ?? ""],
    [t("profile.place"), contact?.place ?? ""],
    [t("profile.notice"), contact?.notice ?? ""],
    [t("profile.links"), (contact?.links ?? []).join("\n")],
    [t("profile.rightToWork"), (contact?.rightToWork ?? []).join("\n")],
    [t("profile.languages"), (contact?.languages ?? []).join("\n")],
  ];
}

const yesOrNo = (t: TFunction, yes: boolean) =>
  yes ? t("preferences.remoteYes") : t("profile.clash.no");

function preferencesSay({ t, locale }: Words, { preferences }: Profile): readonly Said[] {
  const { roles = [], places = [], remote = false, salary } = preferences ?? {};
  return [
    [t("preferences.roles"), roles.join("\n")],
    [t("preferences.places"), places.join("\n")],
    [t("preferences.remoteWork"), yesOrNo(t, remote)],
    [t("preferences.salary"), (salary && salaryText(t, locale, salary)) ?? ""],
  ];
}

const yearText = (given: number | undefined, locale: Locale) =>
  given === undefined ? "" : year(given, locale);

const jobSays = ({ t, locale }: Words, job: Job): readonly Said[] => [
  [t("job.company"), job.company],
  [t("job.role"), job.role],
  [t("job.from"), yearText(job.from, locale)],
  [t("job.to"), job.to === undefined ? t("job.current") : year(job.to, locale)],
];

const workSays = (
  { t }: Words,
  { text, skills }: Pick<Entry, "text" | "skills">,
): readonly Said[] => [
  [t("entry.text"), text],
  [t("entry.skills"), skillsText(skills)],
];

/** The row `id` of the profile, or null once it is not there. */
function rowSays(words: Words, profile: Profile, id: string): readonly Said[] | null {
  const { t, locale } = words;
  const job = profile.jobs.find((one) => one.id === id);
  if (job !== undefined) return jobSays(words, job);
  const entries = [...profile.jobs.flatMap((one) => one.entries), ...profile.others];
  const entry = entries.find((one) => one.id === id);
  if (entry !== undefined)
    return [
      [t("entry.name"), entry.name],
      ...workSays(words, entry),
      [t("entry.useInCvs"), yesOrNo(t, entry.useInCvs)],
    ];
  const study = profile.studies.find((one) => one.id === id);
  if (study !== undefined)
    return [
      [t("study.what"), study.what],
      [t("study.where"), study.where],
      [t("job.from"), yearText(study.from, locale)],
      [t("job.to"), yearText(study.to, locale)],
    ];
  const found = profile.certifications.find((one) => one.id === id);
  if (found === undefined) return null;
  return [
    [t("certification.name"), found.name],
    [t("certification.issuer"), found.issuer],
    [t("certification.year"), yearText(found.year, locale)],
  ];
}

/** What the form shows of `profile`, or null once what it is about, or a new entry's job, is gone. */
export function saysOf(words: Words, of: FormOf, profile: Profile): readonly Said[] | null {
  if (of.kind === "contact") return contactSays(words, profile);
  if (of.kind === "preferences") return preferencesSay(words, profile);
  if (of.kind === "setup")
    return [...contactSays(words, profile), ...preferencesSay(words, profile)];
  if (of.kind === "row") return rowSays(words, profile, of.id);
  const jobId = of.kind === "work" ? of.id : of.kind === "newEntry" ? of.job : undefined;
  if (jobId === undefined) return [];
  const job = profile.jobs.find((one) => one.id === jobId);
  if (job === undefined) return null;
  return of.kind === "work" ? workSays(words, job.work ?? { text: "", skills: [] }) : [];
}

/** What `newer` says for each field that is not as in `opened`, or null once it is gone. */
export function newlySaid(
  opened: readonly Said[] | null,
  newer: readonly Said[] | null,
): readonly Said[] | null {
  const before = new Map(opened);
  return newer && newer.filter(([name, says]) => before.get(name) !== says);
}
