import type { HelperAsk, HelperAsked } from "../../shared/helper-calls.ts";
import { recipientUsed } from "../../shared/helper-recipient.ts";
import { type BoxDraft, boxes, setSending } from "./box-draft.ts";
import type { AskedModel } from "./model-mention.ts";

/** Asks a helper on the model the person named. It fails when the app could not keep the ask. */
export type Ask = (asked: Omit<HelperAsk, "application">) => Promise<HelperAsked>;

interface Asked {
  readonly text: string;
  readonly model: AskedModel;
}

const WHY = { limit: "helperLimit", noRun: "helperNoRun", changed: "helperChanged" } as const;

/**
 * Asks a helper on `model` from the box `key`. The box holds its words and their model until the
 * helper started and only then empties, so words for one provider never join a draft for another.
 */
export async function sendAsk(key: string, { text, model }: Asked, ask: Ask): Promise<void> {
  if (boxes.get(key).sending) return;
  const written = boxes.get(key).text;
  const back = (unsent: BoxDraft["unsent"]) =>
    boxes.change(key, (now) => ({ ...now, held: false, unsent }));
  boxes.change(key, (now) => ({ ...now, held: true, unsent: false }));
  setSending(key, true);
  try {
    const came = await ask({ text, agent: model.agent, to: recipientUsed(model.agent) });
    if (came !== "asked") return back(WHY[came]);
    // Words the page itself put in the box meanwhile, such as a stopped message's, stay.
    boxes.change(key, (now) => ({
      ...now,
      text: now.text === written ? "" : now.text,
      asks: undefined,
      held: false,
    }));
  } catch (error) {
    back(true);
    throw error;
  } finally {
    setSending(key, false);
  }
}
