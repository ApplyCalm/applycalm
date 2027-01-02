// What the person changes in the review of a new CV on the phone. It holds their changes alone, over
// what the computer gave, so a review read again keeps them. They are in memory until Save.
import { fieldsOf, startingFields } from "@applycalm/core/import-fields";
import { type ProblemsByField, readSave } from "@applycalm/core/import-read";
import type { ImportReview, ImportSave } from "@applycalm/core/import-review";
import type { ImportNow } from "@applycalm/core/phone-link/cv-import";

/** An import whose review waits for the person. */
export type Review = Extract<ImportNow, { readonly kind: "review" }>;
type Values = Readonly<Record<string, string>>;

export interface NewCvDraft {
  /** The review as the computer gave it last. */
  readonly base: Review;
  /** The fields the person changed on this phone, by name. */
  readonly changes: Values;
}

export const draftOf = (base: Review): NewCvDraft => ({ base, changes: {} });

/** The fields as they stand: what the AI found, then what was changed on the computer, then here. */
export const fieldsIn = ({ base, changes }: NewCvDraft): Values =>
  fieldsOf(base.review, { ...base.values, ...changes });

/** The draft with `name` as the person leaves it. One that is as before is no change. */
export function changed({ base, changes }: NewCvDraft, name: string, value: string): NewCvDraft {
  const { [name]: _, ...others } = changes;
  const before = fieldsOf(base.review, base.values)[name] ?? "";
  return { base, changes: value === before ? others : { ...others, [name]: value } };
}

/** The draft over the review as it is `now`. A field that is no longer there goes with its change. */
export function onto({ changes }: NewCvDraft, now: Review): NewCvDraft {
  const before = fieldsOf(now.review, now.values);
  const fields = { ...startingFields(now.review), ...before };
  const kept = Object.entries(changes).filter(
    ([name, value]) => (name in fields || name === "full-name") && fields[name] !== value,
  );
  return { base: now, changes: Object.fromEntries(kept) };
}

export const isChanged = ({ changes }: NewCvDraft): boolean => Object.keys(changes).length > 0;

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
