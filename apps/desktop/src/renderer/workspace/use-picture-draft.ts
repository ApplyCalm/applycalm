// The pictures of the message being written in the box: what the person attached by the
// paperclip, a paste or a drop, and has not sent yet. They stay in the page until Send.
import { useCallback, useMemo, useRef, useState } from "react";
import type { PictureRefusal } from "../../shared/job-pictures.ts";
import { type DraftPicture, fitting, pictureOf } from "./picture-draft.ts";

/** Why nothing was attached: a picture refused, or one the clipboard does not hold yet. */
export type Refused = PictureRefusal | { readonly reason: "notReady" };

export interface PictureDraft {
  readonly pictures: readonly DraftPicture[];
  /** Why the last files did not all join, until the person attaches, removes or sends again. */
  readonly refused: Refused | undefined;
  /** Reads `files` and adds each that is a picture and fits. Folders are no pictures. */
  readonly add: (files: readonly File[], folders?: readonly File[]) => Promise<void>;
  readonly remove: (key: string) => void;
  /** Empties the draft as its message goes, and gives what it held. */
  readonly take: () => readonly DraftPicture[];
  /** Puts back the pictures of a message that was not kept, before any attached since. */
  readonly putBack: (pictures: readonly DraftPicture[], why?: Refused) => void;
  readonly refuse: (why: Refused) => void;
}

/** The picture as an address the strip draws: the page's policy allows no other for bytes. */
const addressOf = (file: File, kind: string) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("A picture was read as no address"));
    });
    reader.addEventListener("error", () => reject(reader.error ?? new Error("Unread picture")));
    reader.readAsDataURL(new Blob([file], { type: `image/${kind}` }));
  });

async function read(file: File): Promise<DraftPicture | PictureRefusal> {
  const picture = pictureOf(file.name, new Uint8Array(await file.arrayBuffer()));
  if ("reason" in picture) return picture;
  return { ...picture, key: crypto.randomUUID(), address: await addressOf(file, picture.kind) };
}

/**
 * The draft's pictures. `early` is true while the application takes none yet: every try to attach
 * then says so, and nothing is read.
 */
export function usePictureDraft(early: boolean): PictureDraft {
  // The ref is what the draft holds. Two reads may end in any order, and each fits its pictures
  // to what is held then.
  const held = useRef<readonly DraftPicture[]>([]);
  const [pictures, setPictures] = useState<readonly DraftPicture[]>([]);
  const [refused, setRefused] = useState<Refused>();
  const hold = useCallback((next: readonly DraftPicture[], why: Refused | undefined) => {
    held.current = next;
    setPictures(next);
    setRefused(why);
  }, []);
  const add = useCallback(
    async (files: readonly File[], folders: readonly File[] = []) => {
      if (early) return hold(held.current, { reason: "early" });
      const [folder] = folders;
      const noFolder: Refused | undefined =
        folder === undefined ? undefined : { reason: "kind", picture: folder.name };
      // A file too large is refused by its size, before any of it is read.
      const unread = fitting(held.current, files);
      const all = await Promise.all(unread.taken.map(read));
      const drawn = all.filter((one): one is DraftPicture => "key" in one);
      const sized = drawn.map((picture) => ({
        picture,
        name: picture.name,
        size: picture.bytes.length,
      }));
      const now = fitting(held.current, sized);
      const why = noFolder ?? unread.refused ?? all.find((one) => "reason" in one) ?? now.refused;
      return hold([...held.current, ...now.taken.map(({ picture }) => picture)], why);
    },
    [early, hold],
  );
  return useMemo(
    () => ({
      pictures,
      refused,
      add,
      remove: (key) =>
        hold(
          held.current.filter((picture) => picture.key !== key),
          undefined,
        ),
      take: () => {
        const taken = held.current;
        hold([], undefined);
        return taken;
      },
      putBack: (back, why) => hold([...back, ...held.current], why),
      refuse: (why) => hold(held.current, why),
    }),
    [pictures, refused, add, hold],
  );
}
