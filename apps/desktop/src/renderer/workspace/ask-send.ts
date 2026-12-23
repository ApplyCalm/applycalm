import type { HelperAsk, HelperAsked } from "../../shared/helper-calls.ts";
import { recipientUsed } from "../../shared/helper-recipient.ts";
import { type BoxDraft, boxes, setSending } from "./box-draft.ts";
import type { AskedModel } from "./model-mention.ts";
import { restoredText } from "./picture-draft.ts";

/** Asks a helper on the model the person named. It fails when the app could not keep the ask. */
export type Ask = (asked: Omit<HelperAsk, "application">) => Promise<HelperAsked>;

interface Asked {
  readonly text: string;
  readonly model: AskedModel;
}

const WHY = { limit: "helperLimit", noRun: "helperNoRun", changed: "helperChanged" } as const;

/**
 * Asks a helper on `model` from the box `key`. The box empties at once, as its Send does. When no
 * helper started, the words come back with their own model, whichever the person picked since, so
 * a second press tells no other provider.
 */
export async function sendAsk(key: string, { text, model }: Asked, ask: Ask): Promise<void> {
  if (boxes.get(key).sending) return;
  const back = (unsent: BoxDraft["unsent"]) =>
    boxes.change(key, (now) => ({
      ...now,
      text: restoredText(now.text, text),
      asks: model,
      unsent,
    }));
  boxes.change(key, (now) => ({ ...now, text: "", asks: undefined, unsent: false }));
  setSending(key, true);
  try {
    const came = await ask({ text, agent: model.agent, to: recipientUsed(model.agent) });
    if (came !== "asked") back(WHY[came]);
  } catch (error) {
    back(true);
    throw error;
  } finally {
    setSending(key, false);
  }
}
