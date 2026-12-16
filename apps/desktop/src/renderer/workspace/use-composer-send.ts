import { useRef, useState } from "react";
import type { PictureRefusal } from "../../shared/job-pictures.ts";
import type { BoxDraft } from "./box-draft.ts";
import { type DraftAttachment, restoredText } from "./picture-draft.ts";
import type { PictureDraft, Refused } from "./use-picture-draft.ts";

/**
 * Sends the box's words with its pictures. An answer that comes later says whether the message was
 * kept: undefined when it was, or why not.
 */
export type Send = (
  text: string,
  pictures: readonly DraftAttachment[],
) => Promise<PictureRefusal | undefined> | undefined;

interface Box {
  readonly send: Send | undefined;
  readonly draft: PictureDraft;
  /** Changes the box's draft, which stays its application's after the person leaves it. */
  readonly change: (by: (now: BoxDraft) => BoxDraft) => void;
}

/**
 * The box's Send, as T3 Code's: the box empties at once, and a message that was not kept comes
 * back, its words after anything written since and its pictures first (`restoreComposerDraft`).
 * `busy` is true until the answer comes, and no second message goes before it. The draft's `unsent`
 * is true from a message the main process did not keep until the next send, whatever is attached
 * between.
 */
export function useComposerSend({ send, draft, change }: Box) {
  const [busy, setBusy] = useState(false);
  // Two presses of Enter in one frame both read the same `busy`.
  const going = useRef(false);
  const settle = async (
    answer: Promise<PictureRefusal | undefined>,
    back: (why?: Refused) => void,
  ) => {
    try {
      const refusal = await answer;
      if (refusal !== undefined) back(refusal);
    } catch (error) {
      // The draft comes back with a line that says it was not sent, and the failure rises to the
      // page's console, as every failed call of the page does (PROGRESS, Next 156).
      change((now) => ({ ...now, unsent: true }));
      back();
      throw error;
    } finally {
      going.current = false;
      setBusy(false);
    }
  };
  const submit = (text: string): void => {
    // A message sent while a file is read would go without that picture.
    if (send === undefined || going.current || draft.isReading()) return;
    const pictures = draft.take();
    change((now) => ({ ...now, text: "", unsent: false }));
    const answer = send(text, pictures);
    if (answer === undefined) return;
    going.current = true;
    setBusy(true);
    void settle(answer, (why) => {
      change((now) => ({ ...now, text: restoredText(now.text, text) }));
      draft.putBack(pictures, why);
    });
  };
  return { busy, submit };
}
