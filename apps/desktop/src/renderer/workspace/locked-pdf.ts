// A PDF of the draft that opens only with its password. It waits in the page until the person
// unlocks it there, and its text then takes its place, so neither the password nor the locked file
// goes further (docs/t3/composer.md §8).
import { DOCUMENT_TEXT_MAX, namesEncryption } from "@applycalm/core/picture-kind";
import { type BoxDraft, boxes } from "./box-draft.ts";
import type { DraftAttachment, DraftDocument } from "./picture-draft.ts";

export type LockedFile = DraftDocument & { readonly locked: true };

export const isLockedFile = (file: DraftAttachment): file is LockedFile =>
  "locked" in file && file.locked;

/** `document` as it joins the draft: a PDF that asks for a password is marked as locked. */
export async function lockChecked(document: DraftDocument): Promise<DraftDocument> {
  if (document.kind !== "pdf" || !namesEncryption(document.bytes)) return document;
  const { isLocked } = await import("@applycalm/resume-engine/pdf-lock");
  return (await isLocked(document.bytes)) ? { ...document, locked: true } : document;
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
  const { unlockedText } = await import("@applycalm/resume-engine/pdf-lock");
  const opened = await unlockedText(file.bytes, password, { most: DOCUMENT_TEXT_MAX, signal });
  if (opened === undefined) return undefined;
  if ("text" in opened) {
    boxes.change(draft, (box) => unlockedInto(box, file.key, opened.text));
    return "done";
  }
  const { reason } = opened;
  if (reason === "password") return "wrong";
  boxes.change(draft, (box) => ({ ...box, refused: { reason, picture: file.name } }));
  return "done";
}
