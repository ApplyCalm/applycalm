// What the person changes on a CV's form and has not saved. It keeps the CV as they read it, so a
// save names that one, and a change made on the computer meanwhile is shown before it is replaced.
import { cvSkills } from "@applycalm/core/cv-skills";
import { CV_SUMMARY_MAX, type PhoneCv } from "@applycalm/core/phone-link/cvs";

export type CvForm = Pick<
  PhoneCv,
  "name" | "language" | "title" | "summary" | "entries" | "skillOrder" | "template"
>;
type List = readonly string[];

export interface CvDraft {
  /** The CV as the person read it. */
  readonly base: PhoneCv;
  readonly form: CvForm;
  /** What the computer has of each part that the person and someone there both changed. */
  readonly theirs: Partial<CvForm>;
  /** The entries that left the form, by name, as no CV may show them any more. */
  readonly lost: List;
  /** The computer turned a press away, as it has another CV, and the person's form still differs from
   * that one. */
  readonly clashed: boolean;
}

const formOf = (cv: PhoneCv): CvForm => {
  const { name, language, title, summary, entries, skillOrder, template } = cv;
  return { name, language, title, summary, entries, skillOrder, template };
};

/** The names of the templates, as the computer prints them (resume-engine's templates.ts). */
export const TEMPLATES = ["clean-classic", "compact", "modern"] as const;

export const draftOf = (base: PhoneCv): CvDraft => ({
  base,
  form: formOf(base),
  theirs: {},
  lost: [],
  clashed: false,
});

/** The draft with what the person changed of it now. */
export const typing = (draft: CvDraft, change: Partial<CvForm>): CvDraft => ({
  ...draft,
  form: { ...draft.form, ...change },
});

const sameList = (one: List, other: List): boolean =>
  one.length === other.length && one.every((item, at) => item === other[at]);

const samePart = (one: string | List, other: string | List): boolean =>
  typeof one === "string" || typeof other === "string" ? one === other : sameList(one, other);

/** The entries on the form in its order, by name. */
export const shownEntries = ({ base, form }: Pick<CvDraft, "base" | "form">) =>
  form.entries.flatMap((id) => base.choices.filter((choice) => choice.id === id));

/** The skills of those entries in the order they print, as the computer works them out. */
export const skillsOf = (draft: Pick<CvDraft, "base" | "form">): string[] =>
  cvSkills(draft.form.skillOrder, shownEntries(draft));

/** The computer's skills in its order, where the person changed that order too. They are of the
 * entries the CV has there. */
export const theirSkills = ({ base, theirs }: CvDraft): string[] | undefined =>
  theirs.skillOrder === undefined ? undefined : skillsOf({ base, form: formOf(base) });

const sameForm = (one: CvForm, other: CvForm): boolean =>
  one.name === other.name &&
  one.language === other.language &&
  one.title === other.title &&
  one.summary === other.summary &&
  one.template === other.template &&
  sameList(one.entries, other.entries);

export const isChanged = ({ base, form }: Pick<CvDraft, "base" | "form">): boolean =>
  !sameForm(formOf(base), form) || !sameList(base.skillOrder, form.skillOrder);

const trimmed = (form: CvForm): CvForm => ({
  ...form,
  name: form.name.trim(),
  title: form.title.trim(),
  summary: form.summary.trim(),
});

/** What `saveCv` takes: the form, and the mark of the CV the person read. */
export const saveOf = ({ base, form }: CvDraft) => ({
  ...trimmed(form),
  id: base.id,
  mark: base.mark,
});

/** Whether `now` is the CV that a save of `draft` leaves. The computer keeps an order of the skills
 * only where it differs from that of the entries. */
export const isSaved = (draft: CvDraft, now: PhoneCv): boolean =>
  sameForm(trimmed(draft.form), formOf(now)) &&
  sameList(skillsOf(draft), skillsOf({ base: now, form: formOf(now) }));

/** What keeps the form from being saved. */
export const problemsOf = ({ form }: CvDraft) => ({
  name: form.name.trim() === "",
  summary: form.summary.trim().length > CV_SUMMARY_MAX,
});

/** `list` with `item` moved `by` one place, or as it was where there is none. */
export function movedBy(list: List, item: string, by: -1 | 1): List {
  const at = list.indexOf(item);
  const other = list[at + by];
  if (at < 0 || other === undefined) return list;
  return list.map((one) => (one === item ? other : one === other ? item : one));
}

export const addedEntry = (draft: CvDraft, id: string): CvDraft =>
  typing(draft, { entries: [...draft.form.entries, id] });

interface Merged<T> {
  readonly value: T;
  readonly theirs?: T;
}

/** One part of the form over the CV as it is now. What the person did not change is the computer's. */
function merged<T extends string | List>(
  [before, typed, now]: readonly [T, T, T],
  shown: T | undefined,
): Merged<T> {
  if (samePart(typed, before)) return { value: now };
  const bothChanged = shown !== undefined || !samePart(now, before);
  return bothChanged && !samePart(now, typed) ? { value: typed, theirs: now } : { value: typed };
}

/** The draft over the CV as it is `now`, so that the next save names what the person then sees. */
export function onto({ base, form, theirs }: CvDraft, now: PhoneCv): CvDraft {
  const parts = {
    name: merged([base.name, form.name, now.name], theirs.name),
    language: merged([base.language, form.language, now.language], theirs.language),
    title: merged([base.title, form.title, now.title], theirs.title),
    summary: merged([base.summary, form.summary, now.summary], theirs.summary),
    entries: merged([base.entries, form.entries, now.entries], theirs.entries),
    skillOrder: merged([base.skillOrder, form.skillOrder, now.skillOrder], theirs.skillOrder),
    template: merged([base.template, form.template, now.template], theirs.template),
  };
  const may = new Set(now.choices.map(({ id }) => id));
  const { name, language, title, summary, entries, skillOrder, template } = parts;
  const gone = entries.value.filter((id) => !may.has(id));
  const next = {
    name: name.value,
    language: language.value,
    title: title.value,
    summary: summary.value,
    entries: entries.value.filter((id) => may.has(id)),
    skillOrder: skillOrder.value,
    template: template.value,
  };
  return {
    base: now,
    form: next,
    clashed: isChanged({ base: now, form: next }),
    theirs: {
      ...(name.theirs === undefined ? {} : { name: name.theirs }),
      ...(language.theirs === undefined ? {} : { language: language.theirs }),
      ...(title.theirs === undefined ? {} : { title: title.theirs }),
      ...(summary.theirs === undefined ? {} : { summary: summary.theirs }),
      ...(entries.theirs === undefined ? {} : { entries: entries.theirs }),
      ...(skillOrder.theirs === undefined ? {} : { skillOrder: skillOrder.theirs }),
      ...(template.theirs === undefined ? {} : { template: template.theirs }),
    },
    lost: base.choices.flatMap(({ id, name: called }) => (gone.includes(id) ? [called] : [])),
  };
}
