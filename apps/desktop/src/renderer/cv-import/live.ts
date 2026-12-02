// The plain parts of the live CV import: the main process's files and answers as the page's view,
// a dropped file as the IPC call takes it, and the review's fields as what Save sends.
import {
  CV_FILE_BYTES_MAX,
  type CvFileRow,
  type DroppedFile,
  HEAD_BYTES,
} from "../../shared/import.ts";
import type { FindResult, ImportReview, ImportSave } from "../../shared/import-review.ts";
import type { Fields } from "../profile/form-values.ts";
import { FIELD, type ImportFile, type ImportView } from "./view.ts";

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

/** The step a run's answer brings the page to, with the files beside any notice. */
export function viewOf(result: FindResult, files: readonly ImportFile[]): ImportView {
  if (result.kind === "found") return { step: "review", review: result.review };
  if (result.kind === "nothing") return { step: "nothing", files };
  if (result.kind === "provider") return { step: "provider", files, provider: result.provider };
  const { reason, version } = result;
  // The main process asks its question about a provider; it never refuses a run over one.
  if (reason === "provider") throw new Error("A run was refused over its provider");
  return { step: "refused", files, reason, version };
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

/** What Save sends from the review's fields, or each name left empty, by its field. */
export function readSave(review: ImportReview, get: Fields): SaveRead {
  const cvs = review.cvs.map((cv, at) => ({
    file: cv.file,
    name: get(FIELD.cvName(at)).trim(),
    title: get(FIELD.cvTitle(at)).trim(),
  }));
  const fullName = get(FIELD.fullName).trim();
  const missing = [
    ...cvs.flatMap((cv, at) => (cv.name === "" ? [FIELD.cvName(at)] : [])),
    ...(review.nameMissing && fullName === "" ? [FIELD.fullName] : []),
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
  const ids = review.groups.flatMap((group) => group.entries.map((entry) => entry.id));
  const keep = ids.filter((id) => get(FIELD.keep(id)) === "on");
  return { input: { cvs, contact, keep } };
}
