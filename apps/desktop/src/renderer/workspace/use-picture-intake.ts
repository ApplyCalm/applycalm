// How pictures reach the draft besides the paperclip: a paste into the field and a drop on the box,
// by T3 Code's rules (`onComposerPaste` and the composer's drag handlers in `ChatComposer.tsx`).
import {
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type Dropped, droppedFiles, onDropped, takeDropped } from "./dropped-pictures.ts";
import type { FolderPicker } from "./FolderDialog.tsx";
import { dropHandlers } from "./picture-drop.ts";
import { type HtmlPicture, pasteDoes, transferred } from "./picture-paste.ts";
import { onMac, PASTE_INLINE, pressedChord } from "../shortcuts.ts";
import { pasteIsLong } from "./text-paste.ts";
import type { PictureDraft } from "./use-picture-draft.ts";

// A browser's Copy Image puts only an <img> in the HTML, and a chat message puts its text beside
// it. The parser runs no script and loads nothing.
function htmlPicture(html: string): HtmlPicture {
  if (html.length === 0) return "none";
  const { body } = new DOMParser().parseFromString(html, "text/html");
  if (body.querySelector("img") === null) return "none";
  return body.textContent.trim().length === 0 ? "only-image" : "image-and-text";
}

/** The key that keeps a long paste in the message comes just before the paste it asks for. */
const INLINE_MS = 1000;

/** Folds a paste too long for a field of `max` characters into a file. */
function foldsLong(
  draft: PictureDraft,
  event: ClipboardEvent<HTMLTextAreaElement>,
  max: number | undefined,
): void {
  const text = event.clipboardData.getData("text/plain");
  if (max === undefined || !pasteIsLong(event.currentTarget, text, max)) return;
  event.preventDefault();
  draft.fold(text);
}

function pasted(
  draft: PictureDraft,
  event: ClipboardEvent<HTMLTextAreaElement>,
  max: number | undefined,
): void {
  const data = event.clipboardData;
  const carried = transferred(data);
  const does = pasteDoes({
    ...carried,
    types: data.types,
    plainText: data.getData("text/plain"),
    html: () => htmlPicture(data.getData("text/html")),
  });
  if (does.does === "paste") {
    if (does.beside.length > 0) void draft.add(does.beside);
    foldsLong(draft, event, max);
    return;
  }
  event.preventDefault();
  if (does.does === "wait") draft.refuse({ reason: "notReady" });
  else void draft.add(does.files, carried.folders);
}

const withinBox = (event: DragEvent<HTMLDivElement>): boolean =>
  event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget);

/** Takes the files dropped on application `id`'s row in the sidebar, now and on each drop after. */
function useRowDrops(add: (drop: Dropped) => void, id: string | undefined) {
  useEffect(() => {
    if (id === undefined) return undefined;
    const take = (): void => {
      const dropped = takeDropped(id);
      if (dropped !== undefined) add(dropped);
    };
    take();
    return onDropped(take);
  }, [add, id]);
}

/**
 * The field's paste handler, the box's drag handlers, and whether files are held over the box.
 * A paste that would pass `max` characters becomes a file. With `dropsOf`, the box also takes the files dropped on that application's row in the sidebar.
 */
export function usePictureIntake(
  draft: PictureDraft,
  max: number | undefined,
  dropsOf?: string,
  picker?: FolderPicker,
) {
  const { add } = draft;
  const { choose, source } = picker ?? {};
  const takeDrop = useCallback(
    ({ files, folders, directories }: Dropped) => {
      // Drops on the dialog bubble through its portal to the box behind it.
      if (source) return;
      if (choose && directories?.length) choose({ picked: files, directories });
      else void add(files, folders);
    },
    [add, choose, source],
  );
  useRowDrops(takeDrop, dropsOf);
  const inlineAt = useRef(-INLINE_MS);
  const [over, setOver] = useState(false);
  // Escape ends a drag with no dragleave, so the mark comes off on the window's dragend.
  useEffect(() => {
    if (!over) return undefined;
    const ended = () => setOver(false);
    window.addEventListener("dragend", ended);
    return () => window.removeEventListener("dragend", ended);
  }, [over]);
  const drop = useMemo(
    () =>
      dropHandlers<DragEvent<HTMLDivElement>>({
        within: withinBox,
        mark: setOver,
        take: (event) => {
          takeDrop(droppedFiles(event.dataTransfer));
        },
      }),
    [takeDrop],
  );
  return {
    over,
    drop,
    onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (pressedChord(event, onMac(), PASTE_INLINE)) inlineAt.current = event.timeStamp;
    },
    onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => {
      // The field takes no words now (edit-from.ts), so it takes no files either.
      if (event.currentTarget.readOnly) return;
      const inline = event.timeStamp - inlineAt.current < INLINE_MS;
      inlineAt.current = -INLINE_MS;
      if (inline && event.clipboardData.getData("text/plain") !== "") return;
      pasted(draft, event, max);
    },
  };
}
