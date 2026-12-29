// What an agent asks to run or reach, in parts a card can draw: each character a screen would not
// draw has its name in its place, and a long text is cut in the middle, so its end always shows.
// Built from T3 Code's approvalTextParts (client-runtime, threadRequests.ts).

export interface TextPart {
  readonly text: string;
  /** Set when `text` names a character a screen would not draw. */
  readonly named?: true;
}

export interface TextLimit {
  /** Characters shown at most from the start of a text that is cut. */
  readonly head: number;
  /** Characters shown at most from its end. */
  readonly tail: number;
  /** Runs of named characters, each an element of the page, shown at most before the cut. */
  readonly runs: number;
}

export interface ShownText {
  /** The text, or its start when it is cut. */
  readonly parts: readonly TextPart[];
  /** The end of a text that is cut, or nothing. */
  readonly tail: readonly TextPart[];
  /** How many characters are left out between the two. */
  readonly hidden: number;
}

/** A command, or words: some hundred lines of it. */
export const LONG: TextLimit = { head: 8000, tail: 2000, runs: 500 };
/** A path, one of many in a list. */
export const PATH: TextLimit = { head: 600, tail: 200, runs: 50 };

// Control, format, separator and ignorable characters draw as nothing or as a blank box, and some
// reorder the text beside them.
const UNDRAWN = /[\p{Cc}\p{Zl}\p{Zp}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;
const NAMES: Readonly<Record<string, string>> = {
  "\n": "\\n",
  "\t": "\\t",
  "\r": "\\r",
  "\b": "\\b",
  "\u001B": "\\e",
};
const LAID_OUT: ReadonlySet<string> = new Set(["\n", "\t"]);
// One emoji of the text, with the joiners, selectors and skin tones that belong to it.
const EMOJI = /\p{RGI_Emoji}/gv;

const nameOf = (character: string): string =>
  NAMES[character] ??
  `U+${(character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`;

/** The places of `text` that lie inside an emoji, whose joiners and selectors do draw. */
function insideEmoji(text: string): ReadonlySet<number> {
  const inside = new Set<number>();
  for (const { index, 0: emoji } of text.matchAll(EMOJI))
    for (let at = index; at < index + emoji.length; at += 1) inside.add(at);
  return inside;
}

/** `text` in parts up to `runs` runs of named characters, and where the parts stop. */
function scan(text: string, oneLine: boolean, runs = Number.POSITIVE_INFINITY) {
  const emoji = insideEmoji(text);
  const parts: TextPart[] = [];
  let end = 0;
  let named = 0;
  for (const { index, 0: character } of text.matchAll(UNDRAWN)) {
    if (emoji.has(index) || (!oneLine && LAID_OUT.has(character))) continue;
    const last = parts.at(-1);
    if (last?.named && index === end) {
      parts[parts.length - 1] = { text: `${last.text} ${nameOf(character)}`, named: true };
    } else {
      if (named === runs)
        return { parts: [...parts, { text: text.slice(end, index) }], stop: index };
      if (index > end) parts.push({ text: text.slice(end, index) });
      parts.push({ text: nameOf(character), named: true });
      named += 1;
    }
    end = index + character.length;
  }
  if (end < text.length) parts.push({ text: text.slice(end) });
  return { parts, stop: text.length };
}

/** How many code points `text` has, counted in place, as a diff can be megabytes long. */
function pointsIn(text: string): number {
  let count = 0;
  for (let at = 0; at < text.length; at += (text.codePointAt(at) ?? 0) > 0xffff ? 2 : 1) count += 1;
  return count;
}

/** How many characters `text` has: an emoji is one, and each that draws as nothing counts too. */
function lengthOf(text: string): number {
  let count = pointsIn(text);
  for (const [emoji] of text.matchAll(EMOJI)) count -= pointsIn(emoji) - 1;
  return count;
}

const LETTERS = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** The most of a text read on each side of a cut, which few letters with their marks pass. */
const AROUND = 64;

/** `index`, or the place before it where the letter, emoji or flag it falls in begins. */
function wholeAt(text: string, index: number): number {
  if (index <= 0 || index >= text.length) return index;
  const from = Math.max(0, index - AROUND);
  const near = LETTERS.segment(text.slice(from, index + AROUND)).containing(index - from);
  if (near !== undefined && (near.index > 0 || from === 0)) return from + near.index;
  // One letter with more marks than that is cut, between two whole characters.
  return (text.codePointAt(index - 1) ?? 0) > 0xffff ? index - 1 : index;
}

/**
 * `text` as a card shows it. A text of one line, such as a path, has its line breaks and tabs named
 * too, since a name can hold them to look like another.
 */
export function shownText(
  text: string,
  { head, tail, runs }: TextLimit,
  oneLine = false,
): ShownText {
  const fits = text.length <= head + tail;
  const start = scan(fits ? text : text.slice(0, wholeAt(text, head)), oneLine, runs);
  if (start.stop === text.length) return { parts: start.parts, tail: [], hidden: 0 };
  const from = Math.max(start.stop, wholeAt(text, text.length - tail));
  const end = scan(text.slice(from), oneLine).parts;
  if (from === start.stop) return { parts: [...start.parts, ...end], tail: [], hidden: 0 };
  return { parts: start.parts, tail: end, hidden: lengthOf(text.slice(start.stop, from)) };
}

/** A path in one plain line, whole, its undrawn characters named. */
export const plainPath = (path: string): string =>
  scan(path, true)
    .parts.map(({ text }) => text)
    .join("");

/** A name in one plain line, such as a server's in a sentence, its undrawn characters named. */
export function plainName(name: string): string {
  const { parts, hidden } = shownText(name, { head: 60, tail: 0, runs: 10 }, true);
  return `${parts.map((part) => part.text).join("")}${hidden > 0 ? "…" : ""}`;
}
