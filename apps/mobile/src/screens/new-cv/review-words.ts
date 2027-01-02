// The words of the review of a new CV: when something was, what keeps Save from it, and the names of
// what the person changed.
import { FIELD } from "@applycalm/core/import-fields";
import { agentsEnd, endOf, type FieldProblem } from "@applycalm/core/import-read";
import type {
  ContactChoice,
  ImportReview,
  ReviewEntry,
  ReviewGroup,
} from "@applycalm/core/import-review";
import { isYear } from "@applycalm/core/profile-forms";
import type { TFunction } from "i18next";
import { isolated } from "../../isolated.ts";
import { entriesIn, type NewCvDraft } from "../../jobs/new-cv-draft.ts";
import type { Language } from "../../languages.ts";
import { LOCALE } from "../../when.ts";

type Get = (name: string) => string;
/** An end as Save writes it: null for now, or undefined before the person gave it. */
type End = string | null | undefined;

/** A month as 2021-03, or a year alone, as the phone writes it. */
function monthYear(month: string, language: Language): string {
  if (!month.includes("-")) return month;
  const style = { month: "short", year: "numeric", timeZone: "UTC" } as const;
  return new Intl.DateTimeFormat(LOCALE[language], style).format(Date.parse(`${month}-01`));
}

function timeWords(t: TFunction, from: string | null, to: End, language: Language) {
  const end = to ? monthYear(to, language) : undefined;
  if (from === null) return end;
  const start = monthYear(from, language);
  if (end !== undefined) return t("profile.years", { from: start, to: end });
  return to === null ? t("profile.toNow", { from: start }) : start;
}

/** The end of `entry`, which is `to` where nobody has to ask. */
function endIn(entry: ReviewEntry | undefined, to: string | null, get: Get): End {
  if (entry?.askedEnd === undefined) return to;
  const end = endOf(entry, get);
  if (end === "ended") return agentsEnd(entry);
  if (end === "now") return null;
  return isYear(end) ? end : undefined;
}

const ownOf = ({ entries }: ReviewGroup) => entries.find(({ type }) => type === "role");

/** When the job of `group` was, as Save writes it. */
export const jobTime = (t: TFunction, group: ReviewGroup, get: Get, language: Language) =>
  timeWords(t, group.from, endIn(ownOf(group), group.to, get), language);

/** When a study, a certificate or anything else that is no job was. */
export function entryTime(t: TFunction, entry: ReviewEntry, get: Get, language: Language) {
  const { type, from = null, to = null } = entry;
  if (type === "role") return undefined;
  const end = endIn(entry, to, get);
  // A certificate has the day it was given and runs to no now.
  return type === "certification"
    ? timeWords(t, null, end ?? from, language)
    : timeWords(t, from, end, language);
}

/** What a row is called: the entry's name as it stands, or the file's while that is empty. A new job's
 * own work is called by the job. */
export const entryName = (
  t: TFunction,
  { group, entry }: { readonly group: ReviewGroup; readonly entry: ReviewEntry },
  get: Get,
): string =>
  entry.type === "role"
    ? t("profile.workAs", { role: isolated(group.role) })
    : get(FIELD.entryName(entry.id)).trim() || entry.title;

/** What keeps a field from being saved. */
export function problemWords(t: TFunction, problem: FieldProblem, language: Language): string {
  const count = (value: number) => new Intl.NumberFormat(LOCALE[language]).format(value);
  if (problem === "required") return t("profile.problem.required");
  if (problem === "year") return t("profile.problem.year", { example: 2022 });
  if (problem === "toBeforeFrom") return t("newCv.review.endBeforeStart");
  const max = count(problem.max);
  const words: Readonly<Record<typeof problem.over, string>> = {
    text: t("profile.problem.tooLong", { max }),
    line: t("newCv.review.lineTooLong", { max }),
    lines: t("newCv.review.tooManyLines", { max }),
    skill: t("newCv.review.skillTooLong", { max }),
    skills: t("newCv.review.tooManySkills", { max }),
  };
  return words[problem.over];
}

export const contactLabels = (t: TFunction): Readonly<Record<ContactChoice["field"], string>> => ({
  fullName: t("profile.fullName"),
  email: t("profile.email"),
  phone: t("profile.phone"),
  location: t("profile.place"),
});

/** What the field `name` of `review` is called, each entry by its own name. */
function calledIn(t: TFunction, review: ImportReview, get: Get, name: string): string | undefined {
  if (name === FIELD.cvName(0)) return t("cvs.name");
  if (name === FIELD.cvTitle(0)) return t("cvs.titleOf");
  if (name === FIELD.cvSummary(0)) return t("cvs.summary");
  if (name === FIELD.fullName) return t("profile.fullName");
  const fact = review.contact.find(({ field }) => name === FIELD.contact(field));
  if (fact !== undefined) return contactLabels(t)[fact.field];
  if (review.whole?.links.some((link) => name === FIELD.link(link))) return t("profile.links");
  const row = entriesIn(review).find(({ entry: { id } }) =>
    [
      FIELD.keep(id),
      FIELD.entryName(id),
      FIELD.entryText(id),
      FIELD.entrySkills(id),
      FIELD.entryEnd(id),
      FIELD.entryEndYear(id),
    ].includes(name),
  );
  return row && entryName(t, row, get);
}

/** What the person changed here and has not saved, by name and once each. */
export function changedNames(t: TFunction, { base, changes }: NewCvDraft, get: Get): string[] {
  const names = Object.keys(changes).flatMap((name) => calledIn(t, base.review, get, name) ?? []);
  return [...new Set(names)];
}
