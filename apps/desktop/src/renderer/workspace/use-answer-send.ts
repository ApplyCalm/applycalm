import { useRef, useState } from "react";
import { boxes, reads, setSending } from "./box-draft.ts";
import { useCardActions } from "./card-actions.ts";
import { pressOnce } from "./choice-press.ts";
import { useKept } from "./kept.ts";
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
 * has them, so one that failed or was refused is still there to send again. It takes nothing more
 * while `sending`, which lasts until the card shows the answer.
 */
export function useAnswerSend({ number, save, draft, draftKey, sent }: Answered) {
  const actions = useCardActions();
  const [pressedHere, setPressedHere] = useState<"answer" | "blank">();
  const pressed = useRef(false);
  const [{ pendingAnswer }] = useKept(boxes, draftKey);
  const pending = pendingAnswer ?? pressedHere;
  const sending = pending !== undefined;
  const submit = (text: string | undefined) => {
    if (actions === undefined || number === undefined || boxes.get(draftKey).sending) return;
    if (text === undefined ? reads.get(draftKey) > 0 : draft.blocked()) return;
    const action = text === undefined ? "blank" : "answer";
    const setOff = (off: boolean) => setPressedHere(off ? action : undefined);
    void pressOnce(pressed, setOff, async () => {
      setSending(draftKey, action);
      try {
        if (text === undefined) {
          if ((await actions.leaveBlank(number)) === "notTaken") return "refused";
          boxes.change(draftKey, (now) => ({ ...now, interrupted: [] }));
        } else {
          const { pictures } = boxes.get(draftKey);
          const refusal = await actions.answerQuestion(number, text.trim(), save, pictures);
          if (refusal === "notTaken") return "refused";
          if (refusal !== undefined) {
            draft.refuse(refusal);
            return "refused";
          }
        }
        draft.take();
        sent();
        return "kept";
      } finally {
        setSending(draftKey, false);
      }
    });
  };
  const waits = draft.reading || draft.blocked();
  return {
    send: (text: string) => submit(text),
    leaveBlank: () => submit(undefined),
    pending,
    sending,
    off: sending || waits || actions?.there?.off === true,
  };
}
