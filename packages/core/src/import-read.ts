// Reads the fields of an import's review, on the computer's page and on a phone, into what Save
// sends, and names what it cannot take.
import { FIELD, startingFields } from "./import-fields.ts";
import {
  endsAsked,
  endsEarly,
  IMPORT_MAX,
  type ImportReview,
  type ImportSave,
  type ReviewEntry,
} from "./import-review.ts";
import { type Fields, isYear, latinDigits, linesOf, skillsKept } from "./profile-forms.ts";

/** What Save cannot take in a field: nothing in it, or more than `max` of something. */
export type FieldProblem =
  | "required"
  | "year"
  | "toBeforeFrom"
  | { readonly over: "text" | "line" | "lines" | "skill" | "skills"; readonly max: number };
export type ProblemsByField = Readonly<Record<string, FieldProblem>>;

export type SaveRead = { readonly input: ImportSave } | { readonly problems: ProblemsByField };

export const tooLong = (text: string, max: number): FieldProblem | undefined =>
  text.length > max ? { over: "text", max } : undefined;

const nameProblem = (name: string, max: number): FieldProblem | undefined =>
  name === "" ? "required" : tooLong(name, max);

function linesProblem(lines: readonly string[]): FieldProblem | undefined {
  if (lines.length > IMPORT_MAX.lines) return { over: "lines", max: IMPORT_MAX.lines };
  const long = lines.some((line) => line.length > IMPORT_MAX.line);
  return long ? { over: "line", max: IMPORT_MAX.line } : undefined;
}

function skillsProblem(skills: readonly string[]): FieldProblem | undefined {
  if (skills.length > IMPORT_MAX.skills) return { over: "skills", max: IMPORT_MAX.skills };
  const long = skills.some((skill) => skill.length > IMPORT_MAX.skill);
  return long ? { over: "skill", max: IMPORT_MAX.skill } : undefined;
}

/** The lines under the entry's name. What the agent adds to a job begins with that name again. */
export function linesUnder({ id, type }: ReviewEntry, get: Fields): string[] {
  const lines = linesOf(get(FIELD.entryText(id)));
  const named = type === "achievement" && lines[0] === get(FIELD.entryName(id)).trim();
  return named ? lines.slice(1) : lines;
}

type Edit = NonNullable<ImportSave["edits"]>[number];

/** The fields an entry's row shows once it is open. */
export const entryFields = (id: string) => [
  FIELD.entryName(id),
  FIELD.entryText(id),
  FIELD.entrySkills(id),
];

/** Those of `kept` whose fields differ from what the agent found. */
function editedIn(review: ImportReview, get: Fields, kept: readonly ReviewEntry[]): ReviewEntry[] {
  const start = startingFields(review);
  return kept.filter(({ id }) => entryFields(id).some((name) => get(name) !== start[name]));
}

/** Each entry in the person's words. */
const editsOf = (entries: readonly ReviewEntry[], get: Fields): Edit[] =>
  entries.map(({ id, skills: found }) => {
    const title = get(FIELD.entryName(id)).trim();
    const bullets = linesOf(get(FIELD.entryText(id)));
    return { id, title, bullets, skills: skillsKept(get(FIELD.entrySkills(id)), found) };
  });

type Checked = readonly [field: string, problem: FieldProblem | undefined];

/** Each field of the edited `entries`, as the others go as the agent found them. A new job's own lines take the job's title, not a name. */
const entryChecks = (entries: readonly ReviewEntry[], get: Fields): Checked[] =>
  entries.flatMap(({ id, type, skills: found }): Checked[] => {
    const [name, text, skills] = [FIELD.entryName(id), FIELD.entryText(id), FIELD.entrySkills(id)];
    return [
      [name, type === "role" ? undefined : nameProblem(get(name).trim(), IMPORT_MAX.title)],
      [text, linesProblem(linesOf(get(text)))],
      [skills, skillsProblem(skillsKept(get(skills), found))],
    ];
  });

/** The end the agent gave `entry` where the text writes none, unless it is before the start. */
export const agentsEnd = (entry: ReviewEntry): string | undefined =>
  entry.askedEnd === undefined || endsEarly(entry, entry.askedEnd) ? undefined : entry.askedEnd;

/** The end the person gives `entry`: "ended", "now", or the year they wrote. Empty before they chose. */
export function endOf(entry: ReviewEntry, get: Fields): string {
  const chosen = get(FIELD.entryEnd(entry.id));
  if (chosen === "other") return latinDigits(get(FIELD.entryEndYear(entry.id)).trim());
  // A review saved earlier may hold the agent's end where it is no choice any more.
  return chosen === "ended" && agentsEnd(entry) === undefined ? "" : chosen;
}

/** What is wrong with the end of `entry` now, by the field the person mends it in. */
export function endCheck(entry: ReviewEntry, get: Fields): Checked {
  const end = endOf(entry, get);
  if (get(FIELD.entryEnd(entry.id)) !== "other")
    return [FIELD.entryEnd(entry.id), end === "" ? "required" : undefined];
  const early = isYear(end) && endsEarly(entry, end);
  return [FIELD.entryEndYear(entry.id), !isYear(end) ? "year" : early ? "toBeforeFrom" : undefined];
}

const isOn = (value: string): boolean => value === "on";

/** What Save sends from the review's fields, or what it cannot take, by its field. */
export function readSave(review: ImportReview, get: Fields): SaveRead {
  const cvs = review.cvs.map((cv, at) => ({
    file: cv.file,
    name: get(FIELD.cvName(at)).trim(),
    title: get(FIELD.cvTitle(at)).trim(),
    ...(review.whole !== undefined && cv.summary !== undefined && !isOn(get(FIELD.cvSummary(at)))
      ? { noSummary: true as const }
      : {}),
  }));
  const fullName = get(FIELD.fullName).trim();
  const entries = review.groups.flatMap((group) => group.entries);
  const keep = entries.filter((entry) => isOn(get(FIELD.keep(entry.id))));
  const ids = keep.map((entry) => entry.id);
  const asked = endsAsked(review, ids);
  const edited = editedIn(review, get, keep);
  const checks: Checked[] = [
    ...cvs.flatMap((cv, at): Checked[] => [
      [FIELD.cvName(at), nameProblem(cv.name, IMPORT_MAX.cvName)],
      [FIELD.cvTitle(at), tooLong(cv.title, IMPORT_MAX.title)],
    ]),
    [FIELD.fullName, review.nameMissing ? nameProblem(fullName, IMPORT_MAX.fullName) : undefined],
    ...entryChecks(edited, get),
    ...asked.map((entry) => endCheck(entry, get)),
  ];
  const problems = checks.flatMap(([field, problem]) =>
    problem === undefined ? [] : [[field, problem] as const],
  );
  if (problems.length > 0) return { problems: Object.fromEntries(problems) };
  const contact = Object.fromEntries([
    ...review.contact.flatMap(({ field, choices }) => {
      const chosen = get(FIELD.contact(field));
      // An empty choice, where the review offers one, leaves the fact out.
      return chosen === "" && !choices.includes("") ? [] : [[field, chosen]];
    }),
    ...(review.nameMissing ? [["fullName", fullName]] : []),
  ]);
  const edits = editsOf(edited, get);
  const ends = asked.map((entry) => ({ id: entry.id, end: endOf(entry, get) }));
  const links = review.whole?.links.filter((link) => isOn(get(FIELD.link(link))));
  const more = {
    ...(links !== undefined && { links }),
    ...(edits.length > 0 && { edits }),
    ...(ends.length > 0 && { ends }),
  };
  return { input: { cvs, contact, keep: ids, ...more } };
}
