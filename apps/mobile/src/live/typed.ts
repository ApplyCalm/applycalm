// How the text in the phone's own field becomes what the page's field gets. A keyboard changes the
// end of a text as it corrects a word or as it writes Japanese, so the page takes back what changed
// and gets the rest again.
import type { FromWatcher } from "@applycalm/core/phone-link/live-tab";

export type RemoteKey = Extract<FromWatcher, { readonly type: "key" }>["key"];
/** What goes into the field that has the focus. */
export type Strike =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "key"; readonly key: RemoteKey };

/** Always first in the phone's field, so Backspace changes a field with nothing typed in it, as in
 * T3 Code (features/browser/preview-stream.browser.ts). It has no width. */
export const START = String.fromCharCode(0x200b);

// One Backspace in Chromium takes a whole emoji, and one mark of any other letter.
const EMOJI = `(?:\\p{Extended_Pictographic}|\\p{Emoji_Modifier_Base})(?:\\ufe0f|\\p{Emoji_Modifier})?`;
const UNIT = new RegExp(
  `\\p{Regional_Indicator}{2}|[0-9#*]\\ufe0f?\\u20e3|${EMOJI}(?:\\u200d${EMOJI})*|.`,
  "gsu",
);
/** What each Backspace takes of `text`, in its order. */
export const unitsOf = (text: string): readonly string[] => text.match(UNIT) ?? [];

/** An iPhone empties a field for a password at the first key in it. `key` is the last one the person
 * pressed there, or undefined for a text they pasted. */
export interface Emptied {
  readonly key: string | undefined;
}

/** The phone's field with `value` in place of all it held. `before` is what it held as the iPhone
 * emptied it, which the person took nothing of. */
export function afterEmptied(before: string, value: string): string {
  if (value !== "") return before + value;
  return before === START
    ? ""
    : before.slice(0, before.length - (unitsOf(before).at(-1) ?? "").length);
}

/** The computer keeps this many inputs waiting at most, and takes a text of this length. */
const MOST_BACK = 24;
const LONGEST = 4000;

interface Change {
  readonly strikes: readonly Strike[];
  /** What the page's field ends with once they went in. */
  readonly there: readonly string[];
}

/** The next strikes that bring the end of the page's field from `there` to `wanted`. */
export function changeTo(there: readonly string[], wanted: readonly string[]): Change {
  const other = there.findIndex((unit, at) => unit !== wanted[at]);
  const same = other === -1 ? there.length : other;
  const back = Math.min(there.length - same, MOST_BACK);
  const strikes: Strike[] = Array.from({ length: back }, () => ({ type: "key", key: "Backspace" }));
  const left = there.slice(0, there.length - back);
  if (left.length > same) return { strikes, there: left };
  let text = "";
  let to = same;
  for (; to < wanted.length && text.length + (wanted[to]?.length ?? 0) <= LONGEST; to += 1)
    text += wanted[to] ?? "";
  if (text !== "") strikes.push({ type: "text", text });
  return { strikes, there: wanted.slice(0, to) };
}
