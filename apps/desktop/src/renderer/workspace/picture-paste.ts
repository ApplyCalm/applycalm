// What a paste into the message box attaches, by T3 Code's rule (`composerAttachmentFiles.ts` and
// `workspaceFileDrop.ts`), kept to its parts for pictures. It reads what the clipboard says of each
// file and none of its bytes.

/** A file as the clipboard or a drag names it. */
interface Carried {
  readonly name: string;
  readonly type: string;
  readonly size: number;
}

interface CarriedItem<F> {
  readonly kind: string;
  readonly type?: string;
  readonly getAsFile: () => F | null;
  readonly webkitGetAsEntry: () => { readonly isDirectory: boolean } | null;
}

const isImage = ({ type }: { readonly type: string }): boolean =>
  type.toLowerCase().startsWith("image/");

/**
 * The files a paste or a drop carries, its folders, and how many of its pictures have no file
 * yet, as Chromium offers a photo of macOS's Universal Clipboard still on its way.
 */
export function transferred<F>({ items }: { readonly items: Iterable<CarriedItem<F>> }): {
  files: F[];
  folders: F[];
  unready: number;
} {
  const files: F[] = [];
  const folders: F[] = [];
  let unready = 0;
  for (const item of items) {
    if (item.kind !== "file") continue;
    const file = item.getAsFile();
    if (file === null) unready += isImage({ type: item.type ?? "" }) ? 1 : 0;
    else if (item.webkitGetAsEntry()?.isDirectory === true) folders.push(file);
    else files.push(file);
  }
  return { files, folders, unready };
}

/** Whether a paste offers only a picture Chromium cannot read yet: no file, or an empty one. */
export function pasteNotReady(pasted: {
  readonly types: readonly string[];
  readonly files: readonly Carried[];
  readonly folders: readonly unknown[];
  readonly unready: number;
}): boolean {
  // Text, HTML and links beside the picture paste as usual.
  if (pasted.types.some((type) => type !== "Files") || pasted.folders.length > 0) return false;
  if (pasted.files.length === 0) return pasted.unready > 0;
  return pasted.files.every((file) => file.size === 0 && isImage(file));
}

/**
 * Whether a paste goes to the pictures in place of the text. A word processor adds a picture of
 * the text it copies, which stays text. A browser's Copy Image adds the picture's address as text
 * beside an <img>, and a file manager adds the files' names: both attach.
 */
export function pasteAttaches(pasted: {
  readonly files: readonly Carried[];
  readonly plainText: string;
  readonly htmlIsOnlyImage: boolean;
}): boolean {
  const { files, plainText } = pasted;
  // A file that is no picture is taken too, so the box says why it does not attach.
  if (plainText.length === 0) return files.length > 0;
  const hasImage = files.some(isImage);
  const lines = plainText.split(/\r?\n/).filter((line) => line.length > 0);
  if (lines.length === 0) return hasImage;
  const names = new Set(files.map((file) => file.name));
  if (lines.every((line) => names.has(line))) return true;
  return hasImage && pasted.htmlIsOnlyImage;
}

/** The pictures of a message copied with its text: they attach while the text pastes as text. */
export function besidePastedText<F extends Carried>(pasted: {
  readonly files: readonly F[];
  readonly plainText: string;
  readonly htmlHasImageAndText: boolean;
}): F[] {
  if (pasted.plainText.length === 0 || !pasted.htmlHasImageAndText) return [];
  return pasted.files.filter(isImage);
}

/** What a clipboard's HTML holds: a browser's Copy Image has only an <img>, a chat message has its text too. */
export type HtmlPicture = "only-image" | "image-and-text" | "none";

interface Pasted<F> {
  readonly types: readonly string[];
  readonly files: readonly F[];
  readonly folders: readonly F[];
  readonly unready: number;
  readonly plainText: string;
  /** Reads the clipboard's HTML. It is asked only when files came with text. */
  readonly html: () => HtmlPicture;
}

type PasteDoes<F> =
  | { readonly does: "wait" }
  | { readonly does: "attach"; readonly files: readonly F[] }
  | { readonly does: "paste"; readonly beside: readonly F[] };

/**
 * What a paste into the field does, in the order of T3 Code's `onComposerPaste`: it waits for a
 * picture still on its way, attaches in place of the text, or pastes its text with `beside` attached.
 */
export function pasteDoes<F extends Carried>(pasted: Pasted<F>): PasteDoes<F> {
  const { files, folders, plainText } = pasted;
  if (pasteNotReady(pasted)) return { does: "wait" };
  const html = files.length > 0 && plainText.length > 0 ? pasted.html() : "none";
  const attaches =
    files.length > 0 && pasteAttaches({ files, plainText, htmlIsOnlyImage: html === "only-image" });
  if (folders.length > 0 || attaches) return { does: "attach", files };
  const htmlHasImageAndText = html === "image-and-text";
  return { does: "paste", beside: besidePastedText({ files, plainText, htmlHasImageAndText }) };
}
