// The fields of an import's review by their names, with which the page reads what the person left
// in each and the main process keeps it while they are on another page.
import { Schema } from "effect";
import type { ImportReview } from "./import-review.ts";

export const FIELD = {
  cvName: (at: number) => `cv-${at}-name`,
  cvTitle: (at: number) => `cv-${at}-title`,
  /** Whether the summary of a file from a phone is kept. */
  cvSummary: (at: number) => `cv-${at}-summary`,
  contact: (field: string) => `contact-${field}`,
  /** Whether a link of a file from a phone is kept. */
  link: (link: string) => `link-${link}`,
  /** The name the person writes when no file and no profile gives one. */
  fullName: "full-name",
  keep: (id: string) => `keep-${id}`,
  /** An entry's name, lines and skills, as the person edits them in place. */
  entryName: (id: string) => `entry-${id}-name`,
  entryText: (id: string) => `entry-${id}-text`,
  entrySkills: (id: string) => `entry-${id}-skills`,
  /** Whether an entry whose end nobody wrote "ended" as the agent said, or goes on "now", or "other". */
  entryEnd: (id: string) => `entry-${id}-end`,
  /** The year the person gives for that "other" end. */
  entryEndYear: (id: string) => `entry-${id}-endYear`,
} as const;

/** A name FIELD gives, with an agent's id for an entry as long as Save takes one. */
export const FieldNameSchema = Schema.String.check(
  Schema.isPattern(
    /^(cv-\d{1,3}-(name|title|summary)|contact-[a-zA-Z]{1,20}|link-.{1,500}|full-name|keep-.{1,64}|entry-.{1,64}-(name|text|skills|end|endYear))$/su,
  ),
);

/** The review's fields as they start: what the agent found, the first of each fact, every entry ticked. */
export function startingFields(review: ImportReview): Readonly<Record<string, string>> {
  return Object.fromEntries([
    ...review.cvs.flatMap((cv, at) => [
      [FIELD.cvName(at), cv.name],
      [FIELD.cvTitle(at), cv.title],
      ...(review.whole === undefined || cv.summary === undefined
        ? []
        : [[FIELD.cvSummary(at), "on"]]),
    ]),
    ...(review.whole?.links ?? []).map((link) => [FIELD.link(link), "on"]),
    ...review.contact.map((choice) => [FIELD.contact(choice.field), choice.choices[0] ?? ""]),
    ...review.groups.flatMap((group) =>
      group.entries.flatMap((entry) => [
        [FIELD.keep(entry.id), "on"],
        [FIELD.entryName(entry.id), entry.title],
        [FIELD.entryText(entry.id), entry.text],
        // The person edits this text, so it takes the commas the skills hint asks for.
        [FIELD.entrySkills(entry.id), entry.skills.join(", ")],
        ...(entry.askedEnd === undefined
          ? []
          : [
              [FIELD.entryEnd(entry.id), ""],
              [FIELD.entryEndYear(entry.id), ""],
            ]),
      ]),
    ),
  ]);
}

/** The name of every field `review` has. */
export const fieldNames = (review: ImportReview): ReadonlySet<string> =>
  new Set([
    ...Object.keys(startingFields(review)),
    ...(review.nameMissing ? [FIELD.fullName] : []),
  ]);

/**
 * The review's fields with `changed`, what the person changed in them. My profile can change while
 * the import waits, so a fact they chose that is no longer offered starts again.
 */
export function fieldsOf(
  review: ImportReview,
  changed: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  const gone = review.contact.flatMap(({ field, choices }) => {
    const name = FIELD.contact(field);
    const chosen = changed[name];
    return chosen === undefined || choices.includes(chosen) ? [] : [name];
  });
  const kept = Object.entries(changed).filter(([name]) => !gone.includes(name));
  return { ...startingFields(review), ...Object.fromEntries(kept) };
}
