// The pictures of the message being written in the box: what the person attached by the
// paperclip, a paste or a drop, and has not sent yet. They stay in the page until Send, in the
// draft of the box's application (box-draft.ts).
import { documentKind } from "@applycalm/core/picture-kind";
import { useCallback, useEffect, useMemo } from "react";
import { type BoxDraft, boxes, reads, whileRead } from "./box-draft.ts";
import { useKept } from "./kept.ts";
import { preparePhoto } from "./photo.ts";
import {
  type DraftAttachment,
  type DraftRefusal,
  joinEach,
  pictureOf,
  restored,
  told,
} from "./picture-draft.ts";

/** Why nothing was attached: a picture refused, or one the clipboard does not hold yet. */
export type Refused = DraftRefusal | { readonly reason: "notReady" };

export interface PictureDraft {
  readonly preparing: BoxDraft["preparing"];
  readonly pictures: readonly DraftAttachment[];
  /** Why the last files did not all join, until the person attaches, removes or sends again. */
  readonly refused: Refused | undefined;
  /** True while a file attached is still read: a message sent now would go without it. */
  readonly reading: boolean;
  /** The same as it is this instant: a drop and an Enter may come before the box draws again. */
  readonly isReading: () => boolean;
  /** Reads `files` and adds each that is a picture and fits. Folders are no pictures. */
  readonly add: (files: readonly File[], folders?: readonly File[]) => Promise<void>;
  readonly remove: (key: string) => void;
  /** Empties the draft as its message goes, and gives what it held. */
  readonly take: () => readonly DraftAttachment[];
  /** Puts back the pictures of a message that was not kept, before any attached since. */
  readonly putBack: (pictures: readonly DraftAttachment[], why?: Refused) => void;
  readonly refuse: (why: Refused) => void;
}

/** The bytes as an address the strip draws: the page's policy allows no other for bytes. */
const addressOf = (bytes: Uint8Array<ArrayBuffer>, kind: string) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("A picture was read as no address"));
    });
    reader.addEventListener("error", () => reject(reader.error ?? new Error("Unread picture")));
    reader.readAsDataURL(new Blob([bytes], { type: `image/${kind}` }));
  });

async function read(
  file: File,
  draftKey: string,
): Promise<DraftAttachment | DraftRefusal | undefined> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = documentKind(bytes);
  if (kind !== null) return { name: file.name, key: crypto.randomUUID(), kind, bytes };
  const key = crypto.randomUUID();
  const stop = new AbortController();
  const photo = await preparePhoto(file, bytes, () => {
    boxes.change(draftKey, (now) => ({ ...now, preparing: { name: file.name, key, stop } }));
    return stop.signal;
  });
  if (stop.signal.aborted) return undefined;
  if (!photo) return { reason: "kind", picture: file.name };
  if ("reason" in photo) return photo;
  const picture = pictureOf(photo.name, photo.bytes);
  if ("reason" in picture) return picture;
  // The strip draws the bytes that go to the main process.
  const address = await addressOf(photo.bytes, picture.kind);
  return stop.signal.aborted ? undefined : { ...picture, key, address };
}

function readInto(key: string, files: readonly File[]) {
  const draft = {
    held: () => boxes.get(key).pictures,
    join: (picture: DraftAttachment) =>
      boxes.change(key, (now) => ({
        ...now,
        preparing: undefined,
        pictures: [...now.pictures, picture],
      })),
    finished: () => {
      if (boxes.get(key).preparing) boxes.change(key, (now) => ({ ...now, preparing: undefined }));
    },
  };
  return joinEach(files, draft, (file) => read(file, key));
}

function removeFrom(now: BoxDraft, key: string): BoxDraft {
  if (now.preparing?.key === key) {
    now.preparing.stop.abort();
    return { ...now, preparing: undefined };
  }
  return {
    ...now,
    pictures: now.pictures.filter((picture) => picture.key !== key),
    refused: undefined,
  };
}

/** The reads of the draft `key` under way, whichever box began them (box-draft.ts). */
function useReading(key: string) {
  const [count] = useKept(reads, key);
  const during = useCallback(<T>(step: () => Promise<T>) => whileRead(key, step), [key]);
  const isReading = useCallback(() => reads.get(key) > 0, [key]);
  return { reading: count > 0, isReading, during };
}

/**
 * A "not yet" goes from the draft once the application takes pictures, so the box drawn again
 * after a switch, which takes none until it reads the application, does not say it again.
 */
function useNotYetGoes(stale: boolean, change: (by: (now: BoxDraft) => BoxDraft) => void) {
  useEffect(() => {
    if (stale)
      change((now) => (now.refused?.reason === "early" ? { ...now, refused: undefined } : now));
  }, [stale, change]);
}

/**
 * The pictures of the draft `key`. `early` is true while the application takes none yet: every try
 * to attach then says so, and nothing is read.
 */
export function usePictureDraft(early: boolean, key: string): PictureDraft {
  const [box, change] = useKept(boxes, key);
  const { reading, isReading, during } = useReading(key);
  const held = useCallback(() => boxes.get(key).pictures, [key]);
  const setRefused = useCallback(
    (refused: Refused | undefined) => change((now) => ({ ...now, refused })),
    [change],
  );
  const add = useCallback(
    async (files: readonly File[], folders: readonly File[] = []) => {
      const [folder] = folders;
      const noFolder: Refused | undefined =
        folder === undefined ? undefined : { reason: "kind", picture: folder.name };
      // The last reason goes as the person attaches again. A reason of these files comes at
      // their end, and files that all join leave the line as another try left it by then.
      setRefused(told(early, noFolder));
      if (early) return;
      const why = await during(() => readInto(key, files));
      if (noFolder === undefined && why !== undefined) setRefused(why);
    },
    [early, during, key, setRefused],
  );
  useNotYetGoes(!early && box.refused?.reason === "early", change);
  const { pictures, preparing, refused } = box;
  return useMemo(
    () => ({
      pictures,
      preparing,
      // The line that says "not yet" goes once the application takes pictures.
      refused: refused?.reason === "early" && !early ? undefined : refused,
      reading,
      isReading,
      add,
      remove: (removed) => change((now) => removeFrom(now, removed)),
      take: () => {
        const taken = held();
        change((now) => ({ ...now, pictures: [], refused: undefined }));
        return taken;
      },
      putBack: (back, why) =>
        change((now) => {
          const after = restored(back, now.pictures);
          return { ...now, pictures: after.pictures, refused: why ?? after.refused };
        }),
      refuse: (why) => setRefused(told(early, why)),
    }),
    [pictures, preparing, refused, early, reading, isReading, add, change, held, setRefused],
  );
}
