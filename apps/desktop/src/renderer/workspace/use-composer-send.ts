import type { PictureRefusal } from "../../shared/job-pictures.ts";
import { type BoxDraft, boxes, setSending } from "./box-draft.ts";
import { fieldsBack } from "./field-draft.ts";
import { mentionsBack } from "./mention-draft.ts";
import { type DraftAttachment, restoredText } from "./picture-draft.ts";
import type { PictureDraft, Refused } from "./use-picture-draft.ts";

/** Settings names another AI than the page showed, so nothing went to either. */
export interface AgentChanged {
  readonly reason: "agentChanged";
}

/** Of several links, `count` started and those in `rest` did not. */
interface SomeStarted {
  readonly reason: "someStarted";
  readonly count: number;
  readonly rest: string;
}

/** Why what the box of a new application sent did not all start. */
export type NotStarted = AgentChanged | SomeStarted;

type Refusal = PictureRefusal | NotStarted;

/** What a message names besides its words: fields of the page, and what it mentions. */
export type Names = Pick<BoxDraft, "fields" | "mentions">;

/**
 * Sends the box's words with its pictures and what it names. An answer that comes later says whether
 * the message was kept: undefined when it was, or why not. With `steer`, the turn at work takes it when it can.
 */
export type Send = (
  text: string,
  pictures: readonly DraftAttachment[],
  steer: boolean,
  names: Names,
) => Promise<Refusal | undefined> | undefined;

interface Box {
  readonly key: string;
  readonly send: Send | undefined;
  readonly draft: PictureDraft;
  /** Changes the box's draft, which stays its application's after the person leaves it. */
  readonly change: (by: (now: BoxDraft) => BoxDraft) => void;
}

/**
 * The box's Send, as T3 Code's: the box empties at once, and a message that was not kept comes
 * back, its words after anything written since and its pictures first (`restoreComposerDraft`).
 * `sending` stays true across switches until the answer comes. The draft's `unsent`
 * is true from a message the main process did not keep until the next send, whatever is attached
 * between. `kept` runs once the message is kept, and never for one that came back.
 */
export function useComposerSend({ key, send, draft, change }: Box) {
  const settle = async (
    answer: Promise<Refusal | undefined>,
    back: (why?: Refused, rest?: string) => void,
    kept?: () => void,
  ) => {
    try {
      const refusal = await answer;
      if (refusal === undefined) kept?.();
      else if (refusal.reason === "agentChanged") {
        change((now) => ({ ...now, unsent: "agentChanged" }));
        back();
      } else if (refusal.reason === "someStarted") {
        change((now) => ({ ...now, unsent: { started: refusal.count } }));
        back(undefined, refusal.rest);
      } else back(refusal);
    } catch (error) {
      // The draft comes back with a line that says it was not sent, and the failure rises to the
      // page's console, as every failed call of the page does (PROGRESS, Next 156).
      change((now) => ({ ...now, unsent: true }));
      back();
      throw error;
    } finally {
      setSending(key, false);
    }
  };
  const submit = (text: string, steer = false, kept?: () => void): void => {
    // The file can disappear before the button has redrawn.
    if (send === undefined || boxes.get(key).sending || draft.blocked()) return;
    const [{ fields, mentions }, pictures] = [boxes.get(key), draft.take()];
    change((now) => ({ ...now, text: "", fields: [], mentions: [], unsent: false }));
    const answer = send(text, pictures, steer, { fields, mentions });
    if (answer === undefined) return;
    setSending(key, true);
    const back = (why?: Refused, rest = text) => {
      change((now) => ({
        ...mentionsBack(fieldsBack(now, fields), mentions),
        text: restoredText(now.text, rest),
      }));
      draft.putBack(pictures, why);
    };
    void settle(answer, back, kept);
  };
  return submit;
}
