// The files of one CV import, read in the main process (ARCHITECTURE §7, step 1). The page sees
// each file's name, kind, size and state. The text stays here, for the agent's run, and so do the
// bytes, which the CV the import saves keeps.
import { type CvKind, textOf } from "@applycalm/resume-engine/extract";
import { isBrokenPdf } from "@applycalm/resume-engine/pdf-text";
import { CV_FILES_MAX } from "@applycalm/core/import-review";
import type { CvFileRow, CvFileState } from "../shared/import.ts";
import type { GivenText } from "./cv-given.ts";

/** A file the import read, with the text the agent will sort into CVs and entries. */
export interface ReadCvFile {
  readonly name: string;
  readonly kind: CvKind;
  readonly bytes: Uint8Array;
  readonly text: string;
  /** It came from a phone the person allowed, so its review shows all that Save writes. */
  readonly phone?: true;
}

/** What an import reads: files, or the page or the answers of a CV built with the agent. */
export type ReadSource = ReadCvFile | GivenText;

/** Whether `source` is the file of a phone. */
export const isSent = (source: ReadSource): boolean => "phone" in source && source.phone;

interface Kept {
  readonly row: CvFileRow;
  readonly read: ReadSource | undefined;
}

export interface CvImport {
  /** Reads each file in turn, and gives every file of the import so far. */
  readonly add: (files: readonly { name: string; bytes: Uint8Array }[]) => Promise<CvFileRow[]>;
  /** Turns away a file past the size limit unread, but for its first bytes, and gives every file. */
  readonly addTooBig: (file: TooBigFile) => Promise<CvFileRow[]>;
  /** Keeps a file that could not be read, or one of a held name, unread, and gives every file. */
  readonly addUnread: (name: string, size: number | null) => CvFileRow[];
  /** Takes the file of a phone, which was read apart from the app. */
  readonly keepSent: (file: ReadCvFile) => void;
  /** Takes the page or the answers a CV is built from, which an import holds alone. */
  readonly give: (given: GivenText) => void;
  /** Whether the import holds a file of this name. */
  readonly holds: (name: string) => boolean;
  readonly remove: (id: string) => CvFileRow[];
  /** Every file of the import so far. */
  readonly list: () => CvFileRow[];
  /** All that was read, in the order the person added it. */
  readonly read: () => ReadSource[];
}

/** A file past the size limit: its name, its size and its first bytes, which tell a PDF. */
export interface TooBigFile {
  readonly name: string;
  readonly size: number;
  readonly head: Uint8Array;
}

const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const startsWith = (bytes: Uint8Array, mark: readonly number[]) =>
  mark.every((byte, at) => bytes[at] === byte);
// A ZIP keeps each entry's name as plain bytes, and only a Word file holds this one. A
// spreadsheet or a Pages file is a ZIP too.
const WORD_BODY = "word/document.xml";

/** Whether a file that begins with `head` can still be a PDF or a Word file. */
export const mayBeCv = (head: Uint8Array): boolean =>
  startsWith(head, PDF) || startsWith(head, ZIP);

/** The kind of a file by its bytes, since its name may say anything. */
export function kindOf(bytes: Uint8Array): CvKind | undefined {
  if (startsWith(bytes, PDF)) return "pdf";
  if (startsWith(bytes, ZIP) && Buffer.from(bytes).includes(WORD_BODY)) return "docx";
  return undefined;
}

// mammoth reads only the bytes it is given, so a DOCX that fails is the file's fault.
const isBrokenFile = (kind: CvKind, error: unknown) => kind === "docx" || isBrokenPdf(error);

interface Outcome {
  readonly state: CvFileState;
  readonly text: string | undefined;
}

export async function readDocument(kind: CvKind, bytes: Uint8Array): Promise<Outcome> {
  try {
    const text = await textOf({ kind, bytes });
    return text.trim() === "" ? { state: "pictures", text: undefined } : { state: "read", text };
  } catch (error) {
    if (!isBrokenFile(kind, error)) throw error;
    return { state: "unopened", text: undefined };
  }
}

/** A new import with no files yet. */
export function openCvImport(): CvImport {
  const kept: Kept[] = [];
  let next = 1;
  const rows = () => kept.map((file) => file.row);
  const keep = (row: Omit<CvFileRow, "id">, read?: ReadSource) => {
    kept.push({ row: { id: String(next++), ...row }, read });
  };
  const read = () => kept.flatMap((file) => file.read ?? []);
  // The agent's tool names each file by its name, so a second of one name is not read.
  const held = (name: string) => kept.some((file) => file.row.name === name);

  async function addFile({ name, bytes }: { name: string; bytes: Uint8Array }) {
    const kind = kindOf(bytes);
    const size = bytes.byteLength;
    if (held(name)) return keep({ name, size, state: "added" });
    if (kind === undefined) return keep({ name, size, state: "notCv" });
    if (read().length >= CV_FILES_MAX) return keep({ name, kind, size, state: "tooMany" });
    const { state, text } = await readDocument(kind, bytes);
    keep({ name, kind, size, state }, text === undefined ? text : { name, kind, bytes, text });
  }

  // One add at a time, so two at once cannot both pass the limit of files before either keeps one.
  let queue: Promise<unknown> = Promise.resolve();
  return {
    add: (files) => {
      const done = queue.then(async () => {
        for (const file of files) await addFile(file);
        return rows();
      });
      queue = done.then(
        () => undefined,
        () => undefined,
      );
      return done;
    },
    addTooBig: ({ name, size, head }) => {
      const state = held(name) ? "added" : "tooBig";
      keep(startsWith(head, PDF) ? { name, kind: "pdf", size, state } : { name, size, state });
      return Promise.resolve(rows());
    },
    addUnread: (name, size) => {
      keep({ name, size, state: held(name) ? "added" : "unopened" });
      return rows();
    },
    keepSent: (file) => {
      const { name, kind, bytes } = file;
      const phone = { phone: true as const };
      keep({ name, kind, size: bytes.byteLength, state: "read", ...phone }, { ...file, ...phone });
    },
    give: (given) => {
      keep({ name: given.name, kind: given.kind, size: null, state: "read" }, given);
    },
    holds: held,
    remove: (id) => {
      const at = kept.findIndex((file) => file.row.id === id);
      if (at >= 0) kept.splice(at, 1);
      return rows();
    },
    list: rows,
    read,
  };
}
