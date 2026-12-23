// A paste too long for one message becomes a text file of the draft, by T3 Code's rule
// (`packages/client-runtime/src/textPaste.ts` and `foldPastedText`). Its other limit, 32 KiB, lies
// past the length of every message here.
import { DOCUMENT_TEXT_MAX } from "@applycalm/core/picture-kind";
import type { BoxDraft } from "./box-draft.ts";
import { fitting } from "./picture-draft.ts";

/** What a paste reads of the field it goes into. */
interface PastedInto {
  readonly value: string;
  readonly selectionStart: number;
  readonly selectionEnd: number;
}

/** `text` as a text field holds it, with one character for each line break. */
const inField = (text: string) => text.replace(/\r\n?/gu, "\n");

/** Whether `text` pasted into `field` would make a message of more than `max` characters. */
export function pasteIsLong(field: PastedInto, text: string, max: number): boolean {
  if (text.trim() === "") return false;
  const { value, selectionStart, selectionEnd } = field;
  return value.length - (selectionEnd - selectionStart) + inField(text).length > max;
}

/** The name of the next pasted file beside `names`, as T3 Code numbers them. */
export function nextPastedName(names: readonly string[]): string {
  const taken = new Set(names.map((name) => name.toLowerCase()));
  if (!taken.has("pasted-text.txt")) return "pasted-text.txt";
  let next = 2;
  while (taken.has(`pasted-text-${next}.txt`)) next += 1;
  return `pasted-text-${next}.txt`;
}

/** The draft with a long paste as its last file, or with the reason it holds none. */
export function foldedInto(box: BoxDraft, pasted: string): BoxDraft {
  const text = inField(pasted);
  if (text.length > DOCUMENT_TEXT_MAX)
    return { ...box, folded: undefined, refused: { reason: "pasteLong" } };
  const name = nextPastedName(box.pictures.map((file) => file.name));
  const { size } = new Blob([text]);
  if (fitting([...box.pictures, ...box.interrupted], [{ name, size }]).refused)
    return { ...box, folded: undefined, refused: { reason: "pasteOver" } };
  const file = { key: crypto.randomUUID(), name, kind: "txt" as const, text, size };
  return { ...box, pictures: [...box.pictures, file], folded: name, refused: undefined };
}
