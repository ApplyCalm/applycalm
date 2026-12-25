import type { HelperAsk, HelperAsked } from "../../shared/helper-calls.ts";
import { recipientUsed } from "../../shared/helper-recipient.ts";
import type { SideAsked } from "../../shared/side-chat.ts";
import { type BoxDraft, boxes, setSending } from "./box-draft.ts";
import type { AskedModel } from "./model-mention.ts";

/**
 * Asks a helper on the model the person named, or in the side chat. It fails when the app could not
 * keep the ask.
 */
export type Ask = (asked: Omit<HelperAsk, "application">) => Promise<HelperAsked | SideAsked>;

interface Asked {
  readonly text: string;
  readonly model: Pick<AskedModel, "agent">;
}

const WHY = {
  limit: "helperLimit",
  noRun: "helperNoRun",
  changed: "helperChanged",
  busy: "sideBusy",
  deleting: "sideDeleting",
} as const;

/** What stands in the box once the `sent` words at its start have gone. */
const leftOf = (text: string, sent: string): string =>
  text.startsWith(sent) ? text.slice(sent.length).trimStart() : text;

/**
 * Asks `model` from the box `key`. The box holds its words and their model until the ask was kept
 * and only then lets them go, so words for one provider never join a draft for another.
 */
export async function sendAsk(key: string, { text, model }: Asked, ask: Ask): Promise<void> {
  if (boxes.get(key).sending) return;
  const { text: written, asks } = boxes.get(key);
  const back = (unsent: BoxDraft["unsent"]) =>
    boxes.change(key, (now) => ({ ...now, held: false, unsent }));
  boxes.change(key, (now) => ({ ...now, held: true, unsent: false }));
  setSending(key, true);
  try {
    const came = await ask({ text, agent: model.agent, to: recipientUsed(model.agent) });
    if (came !== "asked") return back(WHY[came]);
    // What the page itself put in the box meanwhile stays: a stopped message, or the next question.
    boxes.change(key, (now) => ({
      ...now,
      text: leftOf(now.text, written),
      asks: now.asks === asks ? undefined : now.asks,
      held: false,
    }));
  } catch (error) {
    back(true);
    throw error;
  } finally {
    setSending(key, false);
  }
}
