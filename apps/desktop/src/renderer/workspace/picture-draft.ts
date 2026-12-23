// The pictures of a message the person has not sent yet. The page checks each one as the store
// will, so the person reads why not before they send. The main process checks again (rule 26).
import {
  PICTURE_BYTES_MAX,
  PICTURE_NAME_MAX,
  type PictureKind,
  pictureKind,
  PICTURES_BYTES_MAX,
  PICTURES_MAX,
} from "@applycalm/core/picture-kind";
import type { PictureRefusal } from "../../shared/job-pictures.ts";
import type { BoxDraft } from "./box-draft.ts";
import { canShrink } from "./photo.ts";
import type { Refused } from "./use-picture-draft.ts";

/** A picture as it goes to the main process. */
export interface ReadPicture {
  readonly name: string;
  readonly kind: PictureKind;
  readonly bytes: Uint8Array;
}

/** A picture of the draft, with the address the strip draws it from. */
export interface DraftPicture extends ReadPicture {
  /** Its own in the draft, since two pictures may share a name. */
  readonly key: string;
  readonly address: string;
}

/** A document of the draft, whose bytes stay in the page until Send. */
export interface DraftDocument {
  readonly key: string;
  readonly name: string;
  readonly kind: "pdf" | "docx" | "locked";
  readonly bytes: Uint8Array;
  /** A PDF that waits for its password. */
  readonly locked?: true;
}

/** A text of the draft that no file on disk holds, such as a long paste. */
export interface DraftText {
  readonly key: string;
  readonly name: string;
  readonly kind: "txt";
  readonly text: string;
  readonly size: number;
}

export type DraftAttachment = DraftPicture | DraftDocument | DraftText;
export type DraftRefusal =
  | PictureRefusal
  | { readonly reason: "readFailed"; readonly picture: string }
  | { readonly reason: "size" | "total"; readonly picture: string; readonly readFailed: true }
  | { readonly reason: "conversion" | "pixels"; readonly picture: string };
type ReadFile = { readonly name: string } & (
  | { readonly bytes: Uint8Array }
  | { readonly text: string; readonly size: number }
);
type HeldFile = ReadFile | { readonly bytes: Uint8Array } | { readonly key: string };

/** The bytes `file` takes of what an application may hold. One not read yet takes none. */
export function sizeOf(file: HeldFile): number {
  if ("bytes" in file) return file.bytes.length;
  return "size" in file ? file.size : 0;
}

/** What is known of a file before it is read. */
interface Unread {
  readonly name: string;
  readonly type?: string;
  readonly size: number;
}

/** Why `file` may not join a draft of `count` pictures and `bytes` bytes, or undefined when it may. */
function refusalOf(file: Unread, count: number, bytes: number): PictureRefusal | undefined {
  if (file.name.length > PICTURE_NAME_MAX) return { reason: "name" };
  if (count + 1 > PICTURES_MAX) return { reason: "count" };
  if (file.size > PICTURE_BYTES_MAX) return { reason: "size", picture: file.name };
  if (bytes + file.size > PICTURES_BYTES_MAX) return { reason: "total" };
  return undefined;
}

/**
 * Which of `files` join a draft that holds `held`, in the order given, and why the first one left
 * out was. It reads no file: a file too large is refused by its size alone.
 */
export function fitting<F extends Unread>(
  held: readonly HeldFile[],
  files: readonly F[],
): { readonly taken: F[]; readonly refused?: PictureRefusal } {
  const taken: F[] = [];
  let bytes = held.reduce((sum, item) => sum + sizeOf(item), 0);
  let refused: PictureRefusal | undefined;
  for (const file of files) {
    const why = refusalOf(file, held.length + taken.length, bytes);
    refused ??= why;
    if (why !== undefined) continue;
    taken.push(file);
    bytes += file.size;
  }
  return refused === undefined ? { taken } : { taken, refused };
}

/** The file `name` once read: a picture by its bytes, or why it is none. */
export function pictureOf(name: string, bytes: Uint8Array): ReadPicture | PictureRefusal {
  const kind = pictureKind(bytes);
  return kind === null ? { reason: "kind", picture: name } : { name, kind, bytes };
}

/** A draft as files join it one at a time. */
interface Joining<P> {
  readonly finished?: () => void;
  readonly interrupted?: (name: string) => void;
  readonly held: () => readonly HeldFile[];
  readonly join: (picture: P) => void;
}

async function joined<F extends Unread, P extends ReadFile>(
  file: F,
  draft: Joining<P>,
  read: (file: F) => Promise<P | DraftRefusal | undefined>,
): Promise<DraftRefusal | undefined> {
  let picture: P | DraftRefusal | undefined;
  try {
    picture = await read(file);
  } catch (error) {
    // A dropped file can move or lose read access before its turn in the batch.
    if (
      error instanceof DOMException &&
      ["NotFoundError", "NotReadableError", "SecurityError"].includes(error.name)
    )
      return { reason: "readFailed", picture: file.name };
    throw error;
  }
  if (!picture) return undefined;
  if ("reason" in picture) return picture;
  // Another picture may have joined while this one was read.
  const sized = { name: picture.name, size: sizeOf(picture) };
  const why = fitting(draft.held(), [sized]).refused;
  if (why === undefined) draft.join(picture);
  return why;
}

/**
 * Reads `files` one after another, and joins each that is a picture and fits what the draft holds
 * by then, so a file that is none takes no picture's place. It gives why the first one left out
 * was. A photo that can shrink counts by its final size once read.
 */
export async function joinEach<F extends Unread, P extends ReadFile>(
  files: readonly F[],
  draft: Joining<P>,
  read: (file: F) => Promise<P | DraftRefusal | undefined>,
): Promise<DraftRefusal | undefined> {
  let refused: DraftRefusal | undefined;
  for (const file of files) {
    let unread: DraftRefusal | undefined = fitting(draft.held(), [file]).refused;
    if (unread?.reason === "size" || unread?.reason === "total") {
      const shrink = await canShrink(file);
      if (shrink === "unreadable" && draft.held().length < PICTURES_MAX)
        draft.interrupted?.(file.name);
      if (shrink === "unreadable") {
        unread = { reason: unread.reason, picture: file.name, readFailed: true };
      } else if (shrink) unread = fitting(draft.held(), [{ name: file.name, size: 0 }]).refused;
    }
    // One read at a time: each file is fitted to the pictures read before it.
    const why = unread ?? (await joined(file, draft, read).finally(draft.finished));
    refused ??= why;
  }
  return refused;
}

/** Whether a draft of `files` holds more than an application takes, so one must go before it is sent. */
export const pastRoom = (files: readonly ReadFile[]): boolean =>
  fitting(
    [],
    files.map((file) => ({ name: file.name, size: sizeOf(file) })),
  ).refused !== undefined;

/**
 * The draft once the pictures of a message that was not kept come back, for the reason `why`: they
 * stand first, and all attached since stay after them, more than an application takes or not.
 */
export const putBackInto = (
  now: BoxDraft,
  back: readonly DraftAttachment[],
  why: Refused | undefined,
): BoxDraft => ({ ...now, pictures: [...back, ...now.pictures], refused: why ?? now.refused });

export type AttachmentBlock = "early" | "unopened";

/** If the application cannot take files yet, explain that before any problem with the file. */
export const told = <R>(
  block: AttachmentBlock | undefined,
  why: R,
): R | { readonly reason: AttachmentBlock } => (block ? { reason: block } : why);

/**
 * The field's text once the words of a message that was not kept come back: after anything the
 * person wrote since, as T3 Code's `restoreComposerDraft` puts them.
 */
export const restoredText = (now: string, sent: string): string =>
  now.trim() === "" ? sent : `${now}\n\n${sent}`;
