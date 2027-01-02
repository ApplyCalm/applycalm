// The plain parts of the live CV import: the main process's files and answers as the page's view,
// and a dropped file as the IPC call takes it.
import {
  CV_FILE_BYTES_MAX,
  type CvFileRow,
  type DroppedFile,
  HEAD_BYTES,
} from "../../shared/import.ts";
import type { ImportState } from "../../shared/import-state.ts";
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
