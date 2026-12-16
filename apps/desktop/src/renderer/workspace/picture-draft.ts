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

export type DraftRefusal =
  | PictureRefusal
  | { readonly reason: "readFailed"; readonly picture: string };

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

/** What is known of a file before it is read. */
interface Unread {
  readonly name: string;
  readonly size: number;
}

/** Why `file` may not join a draft of `count` pictures and `bytes` bytes, or undefined when it may. */
function refusalOf(file: Unread, count: number, bytes: number): PictureRefusal | undefined {
  if (file.name.length > PICTURE_NAME_MAX) return { reason: "name" };
  if (file.size > PICTURE_BYTES_MAX) return { reason: "size", picture: file.name };
  if (count + 1 > PICTURES_MAX) return { reason: "count" };
  if (bytes + file.size > PICTURES_BYTES_MAX) return { reason: "total" };
  return undefined;
}

/**
 * Which of `files` join a draft that holds `held`, in the order given, and why the first one left
 * out was. It reads no file: a file too large is refused by its size alone.
 */
export function fitting<F extends Unread>(
  held: readonly { readonly bytes: Uint8Array }[],
  files: readonly F[],
): { readonly taken: F[]; readonly refused?: PictureRefusal } {
  const taken: F[] = [];
  let bytes = held.reduce((sum, picture) => sum + picture.bytes.length, 0);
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
  readonly held: () => readonly { readonly bytes: Uint8Array }[];
  readonly join: (picture: P) => void;
}

async function joined<F extends Unread, P extends ReadPicture>(
  file: F,
  draft: Joining<P>,
  read: (file: F) => Promise<P | PictureRefusal>,
): Promise<DraftRefusal | undefined> {
  let picture: P | PictureRefusal;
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
  if ("reason" in picture) return picture;
  // Another picture may have joined while this one was read.
  const sized = { name: picture.name, size: picture.bytes.length };
  const why = fitting(draft.held(), [sized]).refused;
  if (why === undefined) draft.join(picture);
  return why;
}

/**
 * Reads `files` one after another, and joins each that is a picture and fits what the draft holds
 * by then, so a file that is none takes no picture's place. It gives why the first one left out
 * was. A file too large is refused by its size, before any of it is read.
 */
export async function joinEach<F extends Unread, P extends ReadPicture>(
  files: readonly F[],
  draft: Joining<P>,
  read: (file: F) => Promise<P | PictureRefusal>,
): Promise<DraftRefusal | undefined> {
  let refused: DraftRefusal | undefined;
  for (const file of files) {
    const unread = fitting(draft.held(), [file]).refused;
    // One read at a time: each file is fitted to the pictures read before it.
    const why = unread ?? (await joined(file, draft, read));
    refused ??= why;
  }
  return refused;
}

/**
 * The draft once the pictures of a message that was not kept come back: they stand first, and
 * those attached since stay while they fit beside them.
 */
export function restored<P extends ReadPicture>(
  back: readonly P[],
  since: readonly P[],
): { readonly pictures: P[]; readonly refused?: PictureRefusal } {
  const sized = since.map((picture) => ({
    picture,
    name: picture.name,
    size: picture.bytes.length,
  }));
  const { taken, refused } = fitting(back, sized);
  const pictures = [...back, ...taken.map(({ picture }) => picture)];
  return refused === undefined ? { pictures } : { pictures, refused };
}

/** What the box tells of a try to attach: while it takes no picture yet, that before any other. */
export const told = <R>(early: boolean, why: R): R | { readonly reason: "early" } =>
  early ? { reason: "early" } : why;

/**
 * The field's text once the words of a message that was not kept come back: after anything the
 * person wrote since, as T3 Code's `restoreComposerDraft` puts them.
 */
export const restoredText = (now: string, sent: string): string =>
  now.trim() === "" ? sent : `${now}\n\n${sent}`;
