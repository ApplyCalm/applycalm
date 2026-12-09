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

/**
 * The field's text once the words of a message that was not kept come back: after anything the
 * person wrote since, as T3 Code's `restoreComposerDraft` puts them.
 */
export const restoredText = (now: string, sent: string): string =>
  now.trim() === "" ? sent : `${now}\n\n${sent}`;
