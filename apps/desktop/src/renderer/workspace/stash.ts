// The messages the person put aside in an application, by T3 Code's rules (useComposerStash.ts).
// The main process keeps them, and the page holds the list it last answered with.
import type { StashedDraft, StashedMessage } from "@applycalm/core/stashed-message";
import type { BoxDraft } from "./box-draft.ts";
import { fieldKey, withField } from "./field-draft.ts";
import { restoredText } from "./picture-draft.ts";
import { ownWords } from "./quote.ts";

/** Why the box's message stays where it is. */
export type PutBlock = "empty" | "files" | "model" | "sending";

/** Why the box cannot be put aside now. `reading` is a file on its way into it. */
export function putBlock(box: BoxDraft, reading: boolean): PutBlock | undefined {
  if (box.held) return "sending";
  if (box.pictures.length > 0 || box.interrupted.length > 0 || box.preparing || reading)
    return "files";
  if (box.asks) return "model";
  return box.text.trim() === "" && box.fields.length === 0 ? "empty" : undefined;
}

/**
 * Why no message comes back now. One on its way may return with its fields and leave no room, and
 * words put aside were not written for the provider the box names.
 */
export function takeBlock(box: BoxDraft): "sending" | "model" | undefined {
  if (box.held || box.sending) return "sending";
  return box.asks ? "model" : undefined;
}

/** The box without what was put aside, or as it is when the person changed it meanwhile. */
export const emptied = (box: BoxDraft, { text, fields }: StashedDraft): BoxDraft =>
  box.text === text && box.fields === fields
    ? { ...box, text: "", fields: [], unsent: false }
    : box;

/** The box with a message put back into it, and whether all of the message is there. */
export function takenBack(box: BoxDraft, { text, fields }: StashedDraft) {
  const joined = fields.reduce(withField, box);
  const held = new Set(joined.fields.map(fieldKey));
  return {
    box: { ...joined, text: text === "" ? box.text : restoredText(box.text, text) },
    whole: fields.every((field) => held.has(fieldKey(field))),
  };
}

const SNIPPET = 90;

/** A message on one line of the list, cut where T3 Code cuts it. One of fields alone reads `named`. */
export function snippetOf({ text }: StashedMessage, named: string): string {
  const line = ownWords(text.trim() === "" ? named : text)
    .replace(/\s+/gu, " ")
    .trim();
  const letters = [...new Intl.Segmenter().segment(line)];
  const end = letters[SNIPPET];
  return end === undefined ? line : `${line.slice(0, end.index)}…`;
}
