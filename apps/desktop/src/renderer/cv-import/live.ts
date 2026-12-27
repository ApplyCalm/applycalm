// The plain parts of the live CV import: the main process's files and answers as the page's view,
// a dropped file as the IPC call takes it, and the review's fields as what Save sends.
import {
  CV_FILE_BYTES_MAX,
  type CvFileRow,
  type DroppedFile,
  HEAD_BYTES,
} from "../../shared/import.ts";
import type { FindResult, ImportReview, ImportSave } from "../../shared/import-review.ts";
import { type Fields, linesOf, skillsOf } from "../profile/form-values.ts";
import { FIELD, type ImportFile, type ImportView, startingFields } from "./view.ts";

const KINDS = { pdf: "PDF", docx: "DOCX" } as const;

/** The files as the page shows them. While the agent runs, each file read is being sorted. */
export function filesOf(rows: readonly CvFileRow[], running: boolean): ImportFile[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    ...(row.kind === undefined ? {} : { kind: KINDS[row.kind] }),
    ...(row.size === null ? {} : { kilobytes: Math.ceil(row.size / 1024) }),
    state: running && row.state === "read" ? "sorting" : row.state,
  }));
}

/**
 * The step a run's answer brings the page to, with the files beside any notice. A run the person
 * `stopped` goes back to the files, even when its answer was on its way.
 */
export function viewOf(
  result: FindResult,
  files: readonly ImportFile[],
  stopped = false,
): ImportView {
  if (stopped || result.kind === "cancelled") return { step: "ready", files };
  if (result.kind === "found") return { step: "review", review: result.review };
  if (result.kind === "nothing" || result.kind === "agentChanged")
    return { step: result.kind, files };
  if (result.kind === "provider") {
    const { provider, eachTime } = result;
    return { step: "provider", files, provider, ...(eachTime ? { eachTime } : {}) };
  }
  const { reason, resetsAt } = result;
  // The main process asks its question about a provider; it never refuses a run over one.
  if (reason === "provider") throw new Error("A run was refused over its provider");
  const reset = resetsAt === undefined ? {} : { resetsAt: new Date(resetsAt) };
  return { step: "refused", files, reason, ...reset };
}

/** A dropped file whole, or one past the size limit by its size and first bytes. */
export async function droppedFile(file: File): Promise<DroppedFile> {
  if (file.size <= CV_FILE_BYTES_MAX)
    return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
  const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  return { name: file.name, size: file.size, head };
}

export type SaveRead =
  | { readonly input: ImportSave }
  | { readonly problems: Readonly<Record<string, "required">> };

type Edit = NonNullable<ImportSave["edits"]>[number];

const entryFields = (id: string) => [
  FIELD.entryName(id),
  FIELD.entryText(id),
  FIELD.entrySkills(id),
];

/** Each kept entry whose fields differ from what the agent found, in the person's words. */
function editsOf(review: ImportReview, get: Fields, keep: readonly string[]): Edit[] {
  const start = startingFields(review);
  return keep.flatMap((id) => {
    if (entryFields(id).every((name) => get(name) === start[name])) return [];
    const title = get(FIELD.entryName(id)).trim();
    const bullets = linesOf(get(FIELD.entryText(id)));
    return [{ id, title, bullets, skills: skillsOf(get(FIELD.entrySkills(id))) }];
  });
}

/** What Save sends from the review's fields, or each name left empty, by its field. */
export function readSave(review: ImportReview, get: Fields): SaveRead {
  const cvs = review.cvs.map((cv, at) => ({
    file: cv.file,
    name: get(FIELD.cvName(at)).trim(),
    title: get(FIELD.cvTitle(at)).trim(),
  }));
  const fullName = get(FIELD.fullName).trim();
  const entries = review.groups.flatMap((group) => group.entries);
  const keep = entries.filter((entry) => get(FIELD.keep(entry.id)) === "on");
  // A new job's own lines take the job's title, so only another entry can lose its name.
  const unnamed = keep.filter(
    (entry) => entry.type !== "role" && get(FIELD.entryName(entry.id)).trim() === "",
  );
  const missing = [
    ...cvs.flatMap((cv, at) => (cv.name === "" ? [FIELD.cvName(at)] : [])),
    ...(review.nameMissing && fullName === "" ? [FIELD.fullName] : []),
    ...unnamed.map((entry) => FIELD.entryName(entry.id)),
  ];
  if (missing.length > 0)
    return { problems: Object.fromEntries(missing.map((field) => [field, "required"])) };
  const contact = Object.fromEntries([
    ...review.contact.flatMap(({ field }) => {
      const chosen = get(FIELD.contact(field));
      return chosen === "" ? [] : [[field, chosen]];
    }),
    ...(review.nameMissing ? [["fullName", fullName]] : []),
  ]);
  const ids = keep.map((entry) => entry.id);
  const edits = editsOf(review, get, ids);
  return { input: { cvs, contact, keep: ids, ...(edits.length === 0 ? {} : { edits }) } };
}
