import { useRef, useState } from "react";
import { boxes, cancelWaiting, setSending } from "./box-draft.ts";
import { pressOnce } from "./choice-press.ts";
import { useKept } from "./kept.ts";
import { useRunActions } from "./run-actions.ts";
import type { PictureDraft } from "./use-picture-draft.ts";

interface Answered {
  readonly number: number | undefined;
  readonly save: boolean;
  /** The draft of the answer's files, and the key it is kept under. */
  readonly draft: PictureDraft;
  readonly draftKey: string;
  /** Lets go of the answer's words once they are kept. */
  readonly sent: () => void;
}

/**
 * Sends the answer on a question card with its files. The card keeps both until the main process
 * has them, so one that failed or was refused is still there to send again.
 */
export function useAnswerSend({ number, save, draft, draftKey, sent }: Answered) {
  const actions = useRunActions();
  const [off, setOff] = useState(false);
  const pressed = useRef(false);
  const [{ sending = false }] = useKept(boxes, draftKey);
  const send = (text: string) => {
    if (actions === undefined || number === undefined || sending || draft.blocked()) return;
    void pressOnce(pressed, setOff, async () => {
      setSending(draftKey, true);
      try {
        const { pictures } = boxes.get(draftKey);
        const refusal = await actions.answerQuestion(number, text.trim(), save, pictures);
        if (refusal !== undefined) {
          draft.refuse(refusal);
          return "refused";
        }
        // A file dropped on the card meanwhile has no answer to go with.
        cancelWaiting(draftKey);
        draft.take();
        sent();
        return "kept";
      } finally {
        setSending(draftKey, false);
      }
    });
  };
  const waits = draft.reading || draft.blocked();
  return { send, off: off || sending || waits };
}
