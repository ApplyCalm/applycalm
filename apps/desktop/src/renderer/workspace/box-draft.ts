// The draft of a message box: its words, its pictures, the lines over them and the reads of its
// files under way, kept per application in the page (kept.ts). A send that fails after the person
// left comes back to its own box, and a picture read after they left joins it.
import { keptStore } from "./kept.ts";
import type { DraftAttachment } from "./picture-draft.ts";
import type { Refused } from "./use-picture-draft.ts";

export interface BoxDraft {
  readonly text: string;
  readonly pictures: readonly DraftAttachment[];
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

/** How many reads of files attached to each box are under way. */
export const reads = keptStore<number>(0, (count) => count === 0);

/**
 * Counts a read of files attached to the box `key` for as long as `step` runs, so the box drawn
 * again after a switch knows of a read begun before it, and its Send waits for the picture.
 */
export async function whileRead<T>(key: string, step: () => Promise<T>): Promise<T> {
  reads.change(key, (count) => count + 1);
  try {
    return await step();
  } finally {
    reads.change(key, (count) => count - 1);
  }
}
