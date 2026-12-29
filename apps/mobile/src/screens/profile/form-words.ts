// The words of the forms of My profile: their titles and buttons, their fields in order, and what
// keeps a field from being saved.
import { LINE_MAX, LINES_MAX } from "@applycalm/core/preferences";
import type { Problem } from "@applycalm/core/profile-forms";
import { ENTRY_TEXT_MAX } from "@applycalm/core/profile-inputs";
import type { TFunction } from "i18next";
import type { Language } from "../../languages.ts";
import type { FormDraft } from "../../profile/form-draft.ts";
import type { FormOf, Fields } from "../../profile/forms.ts";
import { LOCALE } from "../../when.ts";
import type { Fills, Keys } from "../cv/TextPart.tsx";

type Type = "line" | "text" | "box" | "currency" | "per";

export interface FormField {
  readonly name: string;
  readonly label: string;
  readonly hint?: string;
  readonly type: Type;
  /** The keyboard for what goes in, where that is no text in a language. */
  readonly keys?: Keys;
  /** What the phone can fill in by itself. */
  readonly fills?: Fills;
  /** The name of the group that begins with it. */
  readonly group?: { readonly title: string; readonly note: string };
}

type Kind = FormOf["kind"];

const titles = (t: TFunction, added: boolean): Readonly<Record<Kind, string>> => ({
  contact: t("profile.contactTitle"),
  preferences: t("profile.preferences"),
  job: added ? t("profile.newJob") : t("profile.editJob"),
  work: t("profile.editWork"),
  entry: added ? t("profile.newEntry") : t("profile.editEntry"),
  study: added ? t("profile.newStudy") : t("profile.editStudy"),
  certification: added ? t("profile.newCertification") : t("profile.editCertification"),
});
/** The name of a form, where a new row has its own. */
export const titleOf = (t: TFunction, of: FormOf): string =>
  titles(t, "id" in of && of.id === null)[of.kind];

/** What adds a row again as a new one, once the one the form is about is gone. */
export function anewWords(t: TFunction, kind: Kind): string {
  if (kind === "job") return t("profile.anew.job");
  if (kind === "study") return t("profile.anew.study");
  return kind === "certification" ? t("profile.anew.certification") : t("profile.anew.entry");
}

const saves = (t: TFunction): Readonly<Record<Kind, string>> => ({
  contact: t("profile.saveContact"),
  preferences: t("profile.savePreferences"),
  job: t("profile.saveJob"),
  work: t("profile.saveWork"),
  entry: t("profile.saveEntry"),
  study: t("profile.saveStudy"),
  certification: t("profile.saveCertification"),
});
export const saveWords = (t: TFunction, kind: Kind): string => saves(t)[kind];

const contact = (t: TFunction): readonly FormField[] => [
  { name: "name", label: t("profile.fullName"), type: "line", fills: "name" },
  { name: "headline", label: t("profile.headline"), hint: t("profile.headlineHint"), type: "line" },
  { name: "email", label: t("profile.email"), type: "line", keys: "email", fills: "email" },
  { name: "phone", label: t("profile.phone"), type: "line", keys: "phone", fills: "tel" },
  { name: "place", label: t("profile.place"), type: "line" },
  { name: "notice", label: t("profile.notice"), hint: t("profile.noticeHint"), type: "line" },
  {
    name: "links",
    label: t("profile.links"),
    hint: t("profile.linksHint"),
    type: "text",
    keys: "addresses",
  },
  {
    name: "rightToWork",
    label: t("profile.rightToWork"),
    hint: t("profile.rightToWorkHint"),
    type: "text",
  },
  {
    name: "languages",
    label: t("profile.languages"),
    hint: t("profile.languagesHint"),
    type: "text",
  },
];

const preferences = (t: TFunction): readonly FormField[] => [
  { name: "roles", label: t("profile.roles"), hint: t("profile.rolesHint"), type: "text" },
  { name: "places", label: t("profile.places"), hint: t("profile.placesHint"), type: "text" },
  { name: "remote", label: t("profile.remote"), type: "box" },
  {
    name: "salaryLow",
    label: t("profile.from"),
    type: "line",
    keys: "digits",
    group: { title: t("profile.salary"), note: t("profile.salaryHint") },
  },
  { name: "salaryHigh", label: t("profile.to"), type: "line", keys: "digits" },
  { name: "currency", label: t("profile.currency"), type: "currency" },
  { name: "salaryPer", label: t("profile.per"), type: "per" },
];

/** The two years of a job or a study. */
function years(t: TFunction): readonly [FormField, FormField] {
  const hint = t("profile.yearHint", { example: 2022 });
  return [
    { name: "from", label: t("profile.from"), hint, type: "line", keys: "digits" },
    { name: "to", label: t("profile.to"), hint, type: "line", keys: "digits" },
  ];
}

const words = (t: TFunction): readonly FormField[] => [
  { name: "text", label: t("profile.text"), hint: t("profile.textHint"), type: "text" },
  { name: "skills", label: t("profile.skills"), hint: t("profile.skillsHint"), type: "line" },
];

function job(t: TFunction, fields: Fields): readonly FormField[] {
  const [from, to] = years(t);
  return [
    { name: "company", label: t("profile.company"), type: "line" },
    { name: "role", label: t("profile.role"), type: "line" },
    from,
    { name: "current", label: t("profile.current"), type: "box" },
    // A job the person still has ended in no year.
    ...(fields["current"] === "on" ? [] : [to]),
  ];
}

const entry = (t: TFunction): readonly FormField[] => [
  { name: "name", label: t("profile.name"), hint: t("profile.nameHint"), type: "line" },
  ...words(t),
  { name: "use", label: t("profile.use"), type: "box" },
];

const study = (t: TFunction): readonly FormField[] => [
  { name: "what", label: t("profile.what"), type: "line" },
  { name: "where", label: t("profile.where"), type: "line" },
  ...years(t),
];

const certification = (t: TFunction): readonly FormField[] => [
  { name: "name", label: t("profile.certification"), type: "line" },
  { name: "issuer", label: t("profile.issuer"), type: "line" },
  {
    name: "year",
    label: t("profile.year"),
    hint: t("profile.yearHint", { example: 2022 }),
    type: "line",
    keys: "digits",
  },
];

type ToFields = (t: TFunction, fields: Fields) => readonly FormField[];
const FIELDS: Readonly<Record<Kind, ToFields>> = {
  contact,
  preferences,
  job,
  entry,
  study,
  certification,
  work: words,
};
/** The fields of a form in their order, as `fields` stand now. */
export const fieldsFor = (t: TFunction, kind: Kind, fields: Fields): readonly FormField[] =>
  FIELDS[kind](t, fields);

/** The names of the fields that both sides changed, in the form's order. */
export const clashing = (t: TFunction, kind: Kind, { fields, theirs }: FormDraft): string[] =>
  fieldsFor(t, kind, fields).flatMap(({ name, label }) => {
    if (theirs[name] === undefined) return [];
    // The switch stands for the end of the job, which is a year on the other side.
    if (name === "current") return [t("profile.to")];
    return [name === "salaryPer" ? t("profile.salary") : label];
  });

interface Mending {
  readonly name: string;
  readonly problem: Problem;
}

/** What keeps the field `name` from being saved, in words. */
export function problemWords(t: TFunction, { name, problem }: Mending, language: Language): string {
  const count = (value: number) => new Intl.NumberFormat(LOCALE[language]).format(value);
  const limits = { lines: count(LINES_MAX), max: count(LINE_MAX) };
  const all: Readonly<Record<Problem, string>> = {
    required: t("profile.problem.required"),
    year: t("profile.problem.year", { example: 2022 }),
    toMissing: t("profile.problem.toMissing"),
    toBeforeFrom: t("profile.problem.toBeforeFrom"),
    tooLong: t("profile.problem.tooLong", { max: count(ENTRY_TEXT_MAX) }),
    line: t("profile.problem.tooLong", { max: limits.max }),
    amount: t("profile.problem.amount", { example: count(45_000) }),
    tooLow: t("profile.problem.tooLow"),
    currency: t("profile.problem.currency"),
    lines:
      name === "skills" ? t("profile.problem.skills", limits) : t("profile.problem.lines", limits),
  };
  return all[problem];
}
