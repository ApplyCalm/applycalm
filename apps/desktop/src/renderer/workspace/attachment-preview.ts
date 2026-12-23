// What the attachment preview shows, as T3 Code's `ExpandedImageDialog` and `AttachmentFilePreview`
// do: a file of the draft, or the pictures of a message already sent, one at a time.
import type { LockedFile } from "./locked-pdf.ts";
import type { DraftDocument, DraftPicture, DraftText } from "./picture-draft.ts";

export interface SentPicture {
  readonly id: number;
  readonly name: string;
}

/** The pictures of one message, and the place of the one the person pressed. */
export interface SentPictures {
  readonly sent: readonly SentPicture[];
  readonly at: number;
}

/** A locked PDF, and the box whose draft holds it, which takes its text once it opens. */
export interface LockedPreview {
  readonly file: LockedFile;
  readonly draft: string;
}

export type Preview = DraftPicture | DraftDocument | DraftText | SentPictures | LockedPreview;

export const isLockedPreview = (preview: Preview): preview is LockedPreview => "file" in preview;

export const isSentPictures = (preview: Preview): preview is SentPictures => "sent" in preview;

export const isText = (preview: Preview): preview is DraftText => "text" in preview;

/** A document has its bytes and no picture's address. */
export const isDocument = (preview: Preview): preview is DraftDocument =>
  "bytes" in preview && !("address" in preview);

/** The place `by` steps on among `count` pictures, going around at both ends as in T3 Code. */
export const turnedTo = (at: number, by: 1 | -1, count: number): number =>
  (at + by + count) % count;

/** The step an arrow key takes. The next picture lies where the line of text goes on. */
export function arrowTurn(key: string, rightToLeft: boolean): 1 | -1 | undefined {
  if (key === "ArrowRight") return rightToLeft ? -1 : 1;
  if (key === "ArrowLeft") return rightToLeft ? 1 : -1;
  return undefined;
}
