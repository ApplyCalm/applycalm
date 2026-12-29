import { type KeyboardEvent, useMemo, useRef } from "react";
import { flushSync } from "react-dom";
import { type BoxDraft, reads } from "./box-draft.ts";
import { caretOnLine } from "./caret-line.ts";
import { focusFieldEnd } from "./field-end.ts";
import { type Recalled, recallKey, sentWords, step } from "./recall.ts";

export interface RecallOf {
  /** Names the draft, as the box stays while the person goes from one application to another. */
  readonly draftKey: string;
  /** What the person sent in the application, the first first. Without it, the box recalls nothing. */
  readonly sent?: Parameters<typeof sentWords>[0] | undefined;
}

interface RecallWith extends RecallOf {
  readonly box: BoxDraft;
  readonly change: (by: (now: BoxDraft) => BoxDraft) => void;
}

/**
 * Whether the box `draftKey` holds more than words, which a recalled message would seem to go with,
 * or reads a file that is to join it.
 */
export const holdsMore = (
  draftKey: string,
  { held = false, asks, preparing, ...box }: BoxDraft,
): boolean =>
  held ||
  reads.get(draftKey) > 0 ||
  asks !== undefined ||
  preparing !== undefined ||
  [box.pictures, box.fields, box.mentions, box.interrupted].some(({ length }) => length > 0);

/** Up and Down in the field, which go through what the person sent, until they change it. */
export function useRecall({ draftKey, sent = [], box, change }: RecallWith) {
  const last = useRef<{ readonly draftKey: string; readonly recalled: Recalled | undefined }>(null);
  const words = useMemo(() => sentWords(sent), [sent]);
  /** Answers whether it took the key. */
  const takesKey = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    const { key, shiftKey, altKey, metaKey, ctrlKey, keyCode, currentTarget } = event;
    const { isComposing } = event.nativeEvent;
    const press = { key, shiftKey, altKey, metaKey, ctrlKey, isComposing, keyCode };
    const way = holdsMore(draftKey, box) ? undefined : recallKey(press);
    if (way === undefined) return false;
    const recalled = last.current?.draftKey === draftKey ? last.current.recalled : undefined;
    const next = step(words, { text: box.text, recalled }, way);
    if (next === undefined || !caretOnLine(currentTarget, way === "back" ? "first" : "last"))
      return false;
    event.preventDefault();
    last.current = { draftKey, recalled: next.recalled };
    flushSync(() => change((now) => ({ ...now, text: next.text })));
    focusFieldEnd();
    return true;
  };
  return {
    takesKey,
    /** A change by hand makes the words a draft of the person's own, even one they take back. */
    onChange: () => {
      last.current = null;
    },
  };
}
