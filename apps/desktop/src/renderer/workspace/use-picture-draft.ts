// The pictures of the message being written in the box: what the person attached by the
// paperclip, a paste or a drop, and has not sent yet. They stay in the page until Send, in the
// draft of the box's application (box-draft.ts).
import { documentKind, pictureKind } from "@applycalm/core/picture-kind";
import { useCallback, useEffect, useMemo } from "react";
import { type BoxDraft, boxes, reads, whileRead } from "./box-draft.ts";
import { useKept } from "./kept.ts";
import { heifHeader } from "./heic.ts";
import { isLockedFile, lockChecked } from "./locked-pdf.ts";
import { preparePhoto } from "./photo.ts";
import {
  type AttachmentBlock,
  type DraftAttachment,
  type DraftRefusal,
  joinEach,
  pictureOf,
  restored,
  told,
} from "./picture-draft.ts";
import { foldedInto } from "./text-paste.ts";

/** Why nothing was attached: a picture refused, or one the clipboard does not hold yet. */
export type Refused =
  | DraftRefusal
  | { readonly reason: "notReady" | "pasteLong" | "pasteOver" | AttachmentBlock };

export interface PictureDraft {
  readonly preparing: BoxDraft["preparing"];
  readonly interrupted: BoxDraft["interrupted"];
  readonly replace: (key: string, file: File) => Promise<void>;
  readonly pictures: readonly DraftAttachment[];
  /** Why the last files did not all join, until the person attaches, removes or sends again. */
  readonly refused: Refused | undefined;
  /** True while a file attached is still read: a message sent now would go without it. */
  readonly reading: boolean;
  /** A drop and an Enter can both arrive before the box draws again. */
  readonly blocked: () => boolean;
  /** Reads `files` and adds each that is a picture and fits. Folders are no pictures. */
  readonly add: (files: readonly File[], folders?: readonly File[]) => Promise<void>;
  /** Takes a paste too long for the message as a text file of the draft. */
  readonly fold: (text: string) => void;
  /** The name of the file the last paste became, for the line that says so. */
  readonly folded: string | undefined;
  readonly remove: (key: string) => void;
  /** Empties the draft as its message goes, and gives what it held. */
  readonly take: () => readonly DraftAttachment[];
  /** Puts back the pictures of a message that was not kept, before any attached since. */
  readonly putBack: (pictures: readonly DraftAttachment[], why?: Refused) => void;
  readonly refuse: (why: Refused) => void;
}

async function readBlob(blob: Blob, signal: AbortSignal, mode: "bytes" | "address") {
  if (signal.aborted) return null;
  const reader = new FileReader();
  const cancel = () => reader.abort();
  signal.addEventListener("abort", cancel);
  try {
    return await new Promise<ArrayBuffer | string | null>((resolve, reject) => {
      reader.addEventListener("load", () => resolve(reader.result));
      reader.addEventListener("abort", () => resolve(null));
      reader.addEventListener("error", () =>
        reject(reader.error ?? new Error("Unread attachment")),
      );
      if (mode === "bytes") reader.readAsArrayBuffer(blob);
      else reader.readAsDataURL(blob);
    });
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

// A hint can show the tile early. Only the bytes decide what joins the draft.
async function looksLikePicture(file: File) {
  if (file.type.startsWith("image/") || /\.(?:gif|webp|png|jpe?g|hei[cf])$/iu.test(file.name))
    return true;
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  return pictureKind(head) !== null || heifHeader(head);
}

interface Replacement {
  readonly key: string;
  readonly stop: AbortController;
}

function replacementFor(draft: string, key: string): Replacement | undefined {
  const previous = boxes.get(draft).interrupted.find((item) => item.key === key);
  if (!previous) return undefined;
  previous.stop?.abort();
  const stop = new AbortController();
  boxes.change(draft, (now) => ({
    ...now,
    interrupted: now.interrupted.map((item) => (item.key === key ? { ...item, stop } : item)),
  }));
  return { key, stop };
}

function recordInterruption(draft: string, name: string, replacing?: Replacement) {
  if (replacing?.stop.signal.aborted) return;
  boxes.change(draft, (now) => ({
    ...now,
    interrupted:
      replacing === undefined
        ? [...now.interrupted, { key: crypto.randomUUID(), name }]
        : now.interrupted.map((item) =>
            item.key === replacing.key ? { key: item.key, name } : item,
          ),
  }));
}

async function read(
  file: File,
  draftKey: string,
  replacing?: Replacement,
): Promise<DraftAttachment | DraftRefusal | undefined> {
  const key = crypto.randomUUID();
  const stop = replacing?.stop ?? new AbortController();
  if (stop.signal.aborted) return undefined;
  const show = () =>
    boxes.change(draftKey, (now) => ({ ...now, preparing: { name: file.name, key, stop } }));
  let shown: boolean;
  let data: ArrayBuffer | string | null;
  try {
    shown = await looksLikePicture(file);
    if (stop.signal.aborted) return undefined;
    if (shown) show();
    data = await readBlob(file, stop.signal, "bytes");
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    if (!stop.signal.aborted) recordInterruption(draftKey, file.name, replacing);
    return undefined;
  }
  if (stop.signal.aborted) return undefined;
  if (!(data instanceof ArrayBuffer)) throw new Error("Missing attachment bytes");
  const bytes = new Uint8Array(data);
  const kind = documentKind(bytes);
  if (kind !== null) {
    const document = await lockChecked({ name: file.name, key, kind, bytes });
    return stop.signal.aborted ? undefined : document;
  }
  if (!shown && heifHeader(bytes)) show();
  const photo = await preparePhoto(file, bytes, stop.signal);
  if (stop.signal.aborted) return undefined;
  if (!photo) return { reason: "kind", picture: file.name };
  if ("reason" in photo) return photo;
  const picture = pictureOf(photo.name, photo.bytes);
  if ("reason" in picture) return picture;
  // The strip draws the bytes that go to the main process.
  const blob = new Blob([photo.bytes], { type: `image/${picture.kind}` });
  const address = await readBlob(blob, stop.signal, "address");
  if (stop.signal.aborted) return undefined;
  if (typeof address !== "string") throw new Error("Missing picture address");
  return { ...picture, key, address };
}

function readInto(key: string, files: readonly File[], replacing?: Replacement) {
  const draft = {
    interrupted: (name: string) => recordInterruption(key, name, replacing),
    held: () => {
      const { pictures, interrupted } = boxes.get(key);
      // A replacement uses the place already reserved for its missing file.
      return [...pictures, ...interrupted.filter((item) => item.key !== replacing?.key)];
    },
    join: (picture: DraftAttachment) =>
      boxes.change(key, (now) => {
        if (replacing?.stop.signal.aborted) return now;
        return {
          ...now,
          preparing: undefined,
          interrupted: now.interrupted.filter((item) => item.key !== replacing?.key),
          pictures: [...now.pictures, picture],
        };
      }),
    finished: () => {
      if (boxes.get(key).preparing) boxes.change(key, (now) => ({ ...now, preparing: undefined }));
    },
  };
  return joinEach(files, draft, (file) => read(file, key, replacing));
}

function removeFrom(now: BoxDraft, key: string): BoxDraft {
  now.interrupted.find((item) => item.key === key)?.stop?.abort();
  if (now.preparing?.key === key) {
    now.preparing.stop.abort();
    return { ...now, preparing: undefined, refused: undefined, folded: undefined };
  }
  return {
    ...now,
    pictures: now.pictures.filter((picture) => picture.key !== key),
    interrupted: now.interrupted.filter((item) => item.key !== key),
    refused: undefined,
    folded: undefined,
  };
}

/** The reads of the draft `key` under way, whichever box began them (box-draft.ts). */
function useReading(key: string) {
  const [count] = useKept(reads, key);
  const during = useCallback(
    <T>(step: () => Promise<T>, signal?: AbortSignal) => whileRead(key, step, signal),
    [key],
  );
  const blocked = useCallback(
    () =>
      reads.get(key) > 0 ||
      boxes.get(key).interrupted.length > 0 ||
      boxes.get(key).pictures.some(isLockedFile),
    [key],
  );
  return { reading: count > 0, blocked, during };
}

// A refusal belongs to the attempt that caused it. Reopening the job can change why files are off.
function useCurrentRefusal(
  refused: Refused | undefined,
  block: AttachmentBlock | undefined,
  change: (by: (now: BoxDraft) => BoxDraft) => void,
) {
  const reason = refused?.reason;
  const stale = (reason === "early" || reason === "unopened") && reason !== block;
  useEffect(() => {
    if (stale) change((now) => (now.refused === refused ? { ...now, refused: undefined } : now));
  }, [stale, refused, change]);
  return stale ? undefined : refused;
}

/** While the application cannot take files, explain why before reading any bytes. */
export function usePictureDraft(block: AttachmentBlock | undefined, key: string): PictureDraft {
  const [box, change] = useKept(boxes, key);
  const { reading, blocked, during } = useReading(key);
  const setRefused = useCallback(
    (refused: Refused | undefined) => change((now) => ({ ...now, refused, folded: undefined })),
    [change],
  );
  const add = useCallback(
    async (files: readonly File[], folders: readonly File[] = [], replacing?: Replacement) => {
      const [folder] = folders;
      const noFolder: Refused | undefined =
        folder === undefined ? undefined : { reason: "kind", picture: folder.name };
      // The last reason goes as the person attaches again. A reason of these files comes at
      // their end, and files that all join leave the line as another try left it by then.
      setRefused(told(block, noFolder));
      if (block) return;
      const why = await during(() => readInto(key, files, replacing), replacing?.stop.signal);
      if (replacing?.stop.signal.aborted) return;
      if (noFolder === undefined && why !== undefined) setRefused(why);
    },
    [block, during, key, setRefused],
  );
  const refused = useCurrentRefusal(box.refused, block, change);
  return useMemo(
    () => ({
      pictures: box.pictures,
      preparing: box.preparing,
      interrupted: box.interrupted,
      replace: async (id, file) => {
        if (block) return setRefused({ reason: block });
        const replacement = replacementFor(key, id);
        if (replacement) await add([file], [], replacement);
      },
      refused,
      reading,
      blocked,
      add,
      // A file the application cannot take leaves the paste over the message's limit.
      fold: (text) =>
        block ? setRefused({ reason: "pasteOver" }) : change((now) => foldedInto(now, text)),
      folded: box.folded,
      remove: (removed) => change((now) => removeFrom(now, removed)),
      take: () => {
        const taken = boxes.get(key).pictures;
        change((now) => ({ ...now, pictures: [], refused: undefined, folded: undefined }));
        return taken;
      },
      putBack: (back, why) =>
        change((now) => {
          const after = restored(back, now.pictures);
          return { ...now, pictures: after.pictures, refused: why ?? after.refused };
        }),
      refuse: (why) => setRefused(told(block, why)),
    }),
    [box, key, block, refused, reading, blocked, add, change, setRefused],
  );
}
