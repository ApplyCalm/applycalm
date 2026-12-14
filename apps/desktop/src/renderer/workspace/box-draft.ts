// The draft of a message box: its words, its pictures and the lines over them, kept per application
// in the page (kept.ts). A send that fails after the person left comes back to its own box.
import { keptStore } from "./kept.ts";
import type { DraftPicture } from "./picture-draft.ts";
import type { Refused } from "./use-picture-draft.ts";

export interface BoxDraft {
  readonly text: string;
  readonly pictures: readonly DraftPicture[];
  /** Why the last files did not all join, until the person attaches, removes or sends again. */
  readonly refused: Refused | undefined;
  /** The last message was not kept, until the next send. */
  readonly unsent: boolean;
}

const EMPTY: BoxDraft = { text: "", pictures: [], refused: undefined, unsent: false };

export const boxes = keptStore(
  EMPTY,
  (box) => box.text === "" && box.pictures.length === 0 && box.refused === undefined && !box.unsent,
);
