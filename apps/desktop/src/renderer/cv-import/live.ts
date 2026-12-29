// The plain parts of the live CV import: the main process's files and answers as the page's view,
// a dropped file as the IPC call takes it, and the review's fields as what Save sends.
import {
  CV_FILE_BYTES_MAX,
  type CvFileRow,
  type DroppedFile,
  HEAD_BYTES,
} from "../../shared/import.ts";
import { FIELD, startingFields } from "../../shared/import-fields.ts";
import {
  endsEarly,
  IMPORT_MAX,
  type ImportReview,
  type ImportSave,
  type ReviewEntry,
} from "../../shared/import-review.ts";
import type { ImportState } from "../../shared/import-state.ts";
import {
  type Fields,
  isYear,
  latinDigits,
  linesOf,
  skillsKept,
} from "@applycalm/core/profile-forms";
import type { ImportFile, ImportView } from "./view.ts";

const KINDS = { pdf: "PDF", docx: "DOCX" } as const;

/** What the row is: a file of a kind, or what a CV built with the agent is made from. */
function kindOf({ kind }: CvFileRow): Pick<ImportFile, "kind" | "given"> {
  if (kind === undefined) return {};
  return kind === "page" || kind === "answers" ? { given: kind } : { kind: KINDS[kind] };
}

/** The files as the page shows them. While the agent runs, each file read is being sorted. */
export function filesOf(rows: readonly CvFileRow[], running: boolean): ImportFile[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    ...kindOf(row),
    ...(row.size === null ? {} : { kilobytes: Math.ceil(row.size / 1024) }),
    state: running && row.state === "read" ? "sorting" : row.state,
  }));
}

type Answered = Extract<ImportState["phase"], { kind: "answered" }>;

/** The step a run's answer brings the page to when there is nothing to review. */
function answerView({ result, ran }: Answered, files: readonly ImportFile[]): ImportView {
  if (result.kind === "nothing" || result.kind === "agentChanged")
    return { step: result.kind, files };
  if (result.kind === "provider") {
    const { provider, eachTime } = result;
    return { step: "provider", files, provider, ...(eachTime ? { eachTime } : {}) };
  }
  const { reason, resetsAt, step } = result;
  // The main process asks its question about a provider; it never refuses a run over one.
  if (reason === "provider") throw new Error("A run was refused over its provider");
  return {
    step: "refused",
    files,
    reason,
    ran,
    ...(resetsAt === undefined ? {} : { resetsAt: new Date(resetsAt) }),
    ...(step === undefined ? {} : { stoppedAt: step }),
  };
}

/** The import the main process keeps as the page's view, with the files beside any notice. */
export function viewOf({ files: rows, phase, opening, stopping }: ImportState): ImportView {
  const ending = stopping && rows.length > 0;
  const files = filesOf(rows, ending || phase.kind === "reading");
  if (ending) return { step: "reading", files, stopping: true };
  if (phase.kind === "reading") return { step: "reading", files, since: new Date(phase.since) };
  if (phase.kind === "failed") return { step: "failed", files };
  if (phase.kind === "answered") return answerView(phase, files);
  if (phase.kind === "files") {
    const more = opening ? ({ opening: true } as const) : {};
    return files.length === 0 ? { step: "choose", ...more } : { step: "ready", files, ...more };
  }
  const { id, review, values, saveFailed, saving } = phase;
  const from = files.find(({ given }) => given !== undefined)?.given;
  const given = new Set(from === undefined ? rows.map(({ name }) => name) : []);
  for (const { file } of review.cvs) given.delete(file);
  return {
    step: "review",
    id,
    review,
    values,
    leftOut: [...given],
    ...(from === undefined ? {} : { given: from }),
    ...(saveFailed ? { saveFailed: true } : {}),
    ...(saving ? { saving: true } : {}),
  };
}

/** A dropped file whole, or one past the size limit by its size and first bytes. */
export async function droppedFile(file: File): Promise<DroppedFile> {
  if (file.size <= CV_FILE_BYTES_MAX)
    return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
  const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  return { name: file.name, size: file.size, head };
}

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

const entryFields = (id: string) => [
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

/** The kept entries whose end the person has to give, and a job with an entry kept under it. */
const endsAsked = (review: ImportReview, keep: readonly ReviewEntry[]): ReviewEntry[] =>
  review.groups.flatMap(({ entries }) => {
    const holds = entries.some((entry) => keep.includes(entry));
    return entries
      .filter((entry) => entry.askedEnd !== undefined)
      .filter((entry) => keep.includes(entry) || (entry.type === "role" && holds));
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

/** What Save sends from the review's fields, or what it cannot take, by its field. */
export function readSave(review: ImportReview, get: Fields): SaveRead {
  const cvs = review.cvs.map((cv, at) => ({
    file: cv.file,
    name: get(FIELD.cvName(at)).trim(),
    title: get(FIELD.cvTitle(at)).trim(),
  }));
  const fullName = get(FIELD.fullName).trim();
  const entries = review.groups.flatMap((group) => group.entries);
  const keep = entries.filter((entry) => get(FIELD.keep(entry.id)) === "on");
  const edited = editedIn(review, get, keep);
  const checks: Checked[] = [
    ...cvs.flatMap((cv, at): Checked[] => [
      [FIELD.cvName(at), nameProblem(cv.name, IMPORT_MAX.cvName)],
      [FIELD.cvTitle(at), tooLong(cv.title, IMPORT_MAX.title)],
    ]),
    [FIELD.fullName, review.nameMissing ? nameProblem(fullName, IMPORT_MAX.fullName) : undefined],
    ...entryChecks(edited, get),
    ...endsAsked(review, keep).map((entry) => endCheck(entry, get)),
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
  const ids = keep.map((entry) => entry.id);
  const edits = editsOf(edited, get);
  const ends = endsAsked(review, keep).map((entry) => ({ id: entry.id, end: endOf(entry, get) }));
  const more = { ...(edits.length > 0 && { edits }), ...(ends.length > 0 && { ends }) };
  return { input: { cvs, contact, keep: ids, ...more } };
}
