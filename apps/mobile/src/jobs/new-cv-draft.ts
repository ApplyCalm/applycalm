// What the person changes in the review of a new CV on the phone. It holds their changes alone, over
// what the computer gave, so a review read again keeps them. They are in memory until Save.
import { FIELD, fieldNames, fieldsOf } from "@applycalm/core/import-fields";
import { agentsEnd, type ProblemsByField, readSave } from "@applycalm/core/import-read";
import { endsAsked, type ImportReview, type ImportSave } from "@applycalm/core/import-review";
import type { ImportNow } from "@applycalm/core/phone-link/cv-import";

/** An import whose review waits for the person. */
export type Review = Extract<ImportNow, { readonly kind: "review" }>;
type Values = Readonly<Record<string, string>>;

export interface NewCvDraft {
  /** The review as the computer gave it last. */
  readonly base: Review;
  /** The fields the person changed on this phone, by name. */
  readonly changes: Values;
  /** What the computer has of each of those that someone changed there too. That of an entry's end is
   * its year, or "now". */
  readonly theirs: Values;
}

export const draftOf = (base: Review): NewCvDraft => ({ base, changes: {}, theirs: {} });

/** The fields as they stand: what the AI found, then what was changed on the computer, then here. */
export const fieldsIn = ({ base, changes }: Omit<NewCvDraft, "theirs">): Values =>
  fieldsOf(base.review, { ...base.values, ...changes });

/** One thing the person can change: its field, with the year where it is the end of an entry. */
type Fact = readonly [name: string, year?: string];

/** What `fields` say of a fact: of an end its year, or that it goes on. */
const says = (fields: Values, [name, year]: Fact): string =>
  (year !== undefined && fields[name] === "other" ? fields[year] : fields[name]) ?? "";

function factsIn(review: ImportReview): readonly Fact[] {
  const ends = new Map(
    entriesIn(review).map(({ entry: { id } }) => [FIELD.entryEnd(id), FIELD.entryEndYear(id)]),
  );
  const years = new Set(ends.values());
  return [...fieldNames(review)].flatMap((name): readonly Fact[] => {
    const year = ends.get(name);
    if (years.has(name)) return [];
    return [year === undefined ? [name] : [name, year]];
  });
}

/** The draft with `name` as the person leaves it. One that is as before is no change. */
export function changed(draft: NewCvDraft, name: string, value: string): NewCvDraft {
  const { base, theirs } = draft;
  const { [name]: _, ...others } = draft.changes;
  const there = fieldsOf(base.review, base.values);
  const changes = value === (there[name] ?? "") ? others : { ...others, [name]: value };
  const fields = fieldsIn({ base, changes });
  const apart = factsIn(base.review).flatMap((fact) => {
    const theirsOf = theirs[fact[0]];
    return theirsOf === undefined || theirsOf === says(fields, fact) ? [] : [[fact[0], theirsOf]];
  });
  return { base, changes, theirs: Object.fromEntries(apart) };
}

/** The changes of a draft whose fields `now` still has. One in an entry keeps the entry as well, so
 * that one left out on the computer meanwhile takes no words of the person with it unsaid. */
function standing({ base, changes }: NewCvDraft, now: ImportReview): ReadonlySet<string> {
  // A contact fact that is no choice any more starts again.
  const offered = fieldsOf(now, changes);
  const names = new Set(Object.keys(changes).filter((name) => offered[name] === changes[name]));
  const fields = fieldsIn({ base, changes });
  for (const { entry } of entriesIn(now)) {
    const keep = FIELD.keep(entry.id);
    if (fields[keep] === "on" && fieldsOfEntry(entry.id).some((name) => names.has(name)))
      names.add(keep);
  }
  return names;
}

/** The draft over the review as it is `now`. A field that is no longer there goes with its change, and
 * one that the computer has otherwise than the person read it stands in `theirs`. */
export function onto(draft: NewCvDraft, now: Review): NewCvDraft {
  const { base } = draft;
  const names = standing(draft, now.review);
  const before = fieldsOf(base.review, base.values);
  const mine = fieldsIn(draft);
  const there = fieldsOf(now.review, now.values);
  const changes: Record<string, string> = {};
  const theirs: Record<string, string> = {};
  for (const fact of factsIn(now.review)) {
    const [name] = fact;
    const fields = fact.flatMap((field) => field ?? []);
    const [own, other] = [says(mine, fact), says(there, fact)];
    if (!fields.some((field) => names.has(field))) continue;
    if (own === other && (mine[name] ?? "") === (there[name] ?? "")) continue;
    for (const field of fields)
      if ((mine[field] ?? "") !== (there[field] ?? "")) changes[field] = mine[field] ?? "";
    if (own !== other && (other !== says(before, fact) || name in draft.theirs))
      theirs[name] = other;
  }
  return { base: now, changes, theirs };
}

export const isChanged = ({ changes }: NewCvDraft): boolean => Object.keys(changes).length > 0;

/** The entries whose end the person has to give as the review stands, by id. */
export function endsToGive(draft: NewCvDraft): ReadonlySet<string> {
  const { review } = draft.base;
  const fields = fieldsIn(draft);
  const kept = entriesIn(review).filter(({ entry }) => fields[FIELD.keep(entry.id)] === "on");
  const asked = endsAsked(
    review,
    kept.map(({ entry }) => entry.id),
  );
  return new Set(asked.filter((entry) => agentsEnd(entry) === undefined).map(({ id }) => id));
}

/** What Save sends, or what keeps it from that, by field. */
export function readDraft(
  draft: NewCvDraft,
): { readonly input: ImportSave } | { readonly problems: ProblemsByField } {
  const fields = fieldsIn(draft);
  return readSave(draft.base.review, (name) => fields[name] ?? "");
}

/** The entries of `review` with the heading each stands under. */
export const entriesIn = ({ groups }: ImportReview) =>
  groups.flatMap((group) => group.entries.map((entry) => ({ group, entry })));

/** The fields of what the entry `id` says. Whether it is kept is another one. */
export const fieldsOfEntry = (id: string): readonly string[] => [
  FIELD.entryName(id),
  FIELD.entryText(id),
  FIELD.entrySkills(id),
  FIELD.entryEnd(id),
  FIELD.entryEndYear(id),
];
