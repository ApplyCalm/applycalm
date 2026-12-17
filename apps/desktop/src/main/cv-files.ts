// The files of one CV import, read in the main process (ARCHITECTURE §7, step 1). The page sees
// each file's name, kind, size and state. The text stays here, for the agent's run.
import { type CvKind, textOf } from "@applycalm/resume-engine/extract";
import { CV_FILES_MAX, type CvFileRow, type CvFileState } from "../shared/import.ts";

/** A file the import read, with the text the agent will sort into CVs and entries. */
export interface ReadCvText {
  readonly name: string;
  readonly text: string;
}

interface Kept {
  readonly row: CvFileRow;
  readonly text: string | undefined;
}

export interface CvImport {
  /** Reads each file in turn, and gives every file of the import so far. */
  readonly add: (files: readonly { name: string; bytes: Uint8Array }[]) => Promise<CvFileRow[]>;
  /** Turns away a file past the size limit unread, but for its first bytes, and gives every file. */
  readonly addTooBig: (file: TooBigFile) => Promise<CvFileRow[]>;
  /** Keeps a file that could not be read, or one of a held name, unread, and gives every file. */
  readonly addUnread: (name: string, size: number | null) => CvFileRow[];
  /** Whether the import holds a file of this name. */
  readonly holds: (name: string) => boolean;
  readonly remove: (id: string) => CvFileRow[];
  /** Every file of the import so far. */
  readonly list: () => CvFileRow[];
  /** The text of every file that was read, in the order the person added them. */
  readonly texts: () => ReadCvText[];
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

/** The kind of a file by its bytes, since its name may say anything. */
export function kindOf(bytes: Uint8Array): CvKind | undefined {
  if (startsWith(bytes, PDF)) return "pdf";
  if (startsWith(bytes, ZIP) && Buffer.from(bytes).includes(WORD_BODY)) return "docx";
  return undefined;
}

// PDF.js's errors for a PDF that is damaged or locked with a password. Any other error, such as a
// missing worker, is the app's own and rises. mammoth reads only the bytes it is given, so a DOCX
// that fails is the file's fault.
const BROKEN_PDF: ReadonlySet<string> = new Set(["InvalidPDFException", "PasswordException"]);

function isBrokenFile(kind: CvKind, error: unknown) {
  if (kind === "docx") return true;
  if (!(error instanceof Error)) return false;
  if (BROKEN_PDF.has(error.name)) return true;
  // PDF.js wraps page format errors when they cross its worker boundary.
  return (
    error.name === "UnknownErrorException" &&
    "details" in error &&
    typeof error.details === "string" &&
    error.details.startsWith("FormatError:")
  );
}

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
  const keep = (row: Omit<CvFileRow, "id">, text?: string) => {
    kept.push({ row: { id: String(next++), ...row }, text });
  };
  const readCount = () => kept.filter((file) => file.text !== undefined).length;
  // The agent's tool names each file by its name, so a second of one name is not read.
  const held = (name: string) => kept.some((file) => file.row.name === name);

  async function addFile({ name, bytes }: { name: string; bytes: Uint8Array }) {
    const kind = kindOf(bytes);
    const size = bytes.byteLength;
    if (held(name)) return keep({ name, size, state: "added" });
    if (kind === undefined) return keep({ name, size, state: "notCv" });
    if (readCount() >= CV_FILES_MAX) return keep({ name, kind, size, state: "tooMany" });
    const { state, text } = await readDocument(kind, bytes);
    keep({ name, kind, size, state }, text);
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
    holds: held,
    remove: (id) => {
      const at = kept.findIndex((file) => file.row.id === id);
      if (at >= 0) kept.splice(at, 1);
      return rows();
    },
    list: rows,
    texts: () =>
      kept.flatMap((file) =>
        file.text === undefined ? [] : [{ name: file.row.name, text: file.text }],
      ),
  };
}
