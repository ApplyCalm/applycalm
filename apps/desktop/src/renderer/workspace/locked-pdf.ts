// A PDF of the draft that opens only with its password. It waits in the page until the person
// unlocks it there, and its text then takes its place. A worker of the page reads it, so neither the
// password nor the locked file goes further (docs/t3/composer.md §8).
import { DOCUMENT_TEXT_MAX, namesEncryption } from "@applycalm/core/picture-kind";
import { type BoxDraft, boxes } from "./box-draft.ts";
import { inTime } from "../pdf-time.ts";
import { isPdfAnswer, type PdfAnswer, type PdfAsk } from "./pdf-lock-ask.ts";
import type { DraftAttachment, DraftDocument, DraftRefusal } from "./picture-draft.ts";

export type LockedFile = DraftDocument & { readonly locked: true };

export const isLockedFile = (file: DraftAttachment): file is LockedFile =>
  "locked" in file && file.locked;

/**
 * What a worker of its own answers of a PDF: that nothing can be read of it when it fails or takes
 * too long. `signal` ends the worker at once.
 */
async function askWorker(ask: PdfAsk, signal: AbortSignal): Promise<PdfAnswer> {
  const { promise, resolve, reject } = Promise.withResolvers<PdfAnswer>();
  const stop = () => reject(new Error("The PDF was let go."));
  const worker = new Worker(new URL("./pdf-lock-worker.ts", import.meta.url), { type: "module" });
  worker.addEventListener("error", stop);
  worker.addEventListener("message", ({ data }: MessageEvent<unknown>) => {
    if (isPdfAnswer(data)) resolve(data);
  });
  signal.addEventListener("abort", stop);
  worker.postMessage(ask, []);
  try {
    return await inTime(promise);
  } catch {
    return { reason: "unreadable" };
  } finally {
    signal.removeEventListener("abort", stop);
    worker.terminate();
  }
}

/**
 * `document` as it joins the draft: a PDF that asks for a password is marked as locked, and one
 * that PDF.js cannot finish is refused, as the main process refuses it.
 */
export async function lockChecked(
  document: DraftDocument,
  signal: AbortSignal,
): Promise<DraftDocument | DraftRefusal> {
  const { kind, name, bytes } = document;
  if (kind !== "pdf" || !namesEncryption(bytes)) return document;
  const answer = await askWorker({ bytes }, signal);
  if ("reason" in answer) return { reason: "unreadable", picture: name };
  return "locked" in answer && answer.locked ? { ...document, locked: true } : document;
}

/** The draft once the PDF `key` opened: its text stands where the locked file stood. */
export function unlockedInto(box: BoxDraft, key: string, text: string): BoxDraft {
  const pictures = box.pictures.map((file) =>
    file.key === key && isLockedFile(file)
      ? { key, name: file.name, kind: "txt" as const, text, size: file.bytes.length }
      : file,
  );
  return { ...box, pictures, refused: undefined, folded: undefined };
}

/**
 * Tries `password` on `file` of the box `draft`. A PDF that opens gives the draft its text, and one
 * that opens without any the agent can read gives the box why. It answers whether the person must
 * try another password, or undefined once `signal` stops it.
 */
export async function unlock(
  { file, draft }: { readonly file: LockedFile; readonly draft: string },
  password: string,
  signal: AbortSignal,
): Promise<"wrong" | "done" | undefined> {
  if (signal.aborted) return undefined;
  const ask = { bytes: file.bytes, password, most: DOCUMENT_TEXT_MAX };
  const opened = await askWorker(ask, signal);
  // The dialog may have closed as the text came, and another may be open by now.
  if (signal.aborted || "locked" in opened) return undefined;
  if ("text" in opened) {
    boxes.change(draft, (box) => unlockedInto(box, file.key, opened.text));
    return "done";
  }
  const { reason } = opened;
  if (reason === "password") return "wrong";
  boxes.change(draft, (box) => ({ ...box, refused: { reason, picture: file.name } }));
  return "done";
}
