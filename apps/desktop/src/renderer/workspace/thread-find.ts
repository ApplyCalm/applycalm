// What find in thread looks for and where a match lies, with no page in hand. Ported from T3
// Code's packages/shared/src/threadSearch.ts and apps/web/src/components/chat/threadFind.ts.

// A typed straight apostrophe or double quote finds a curly one, and a sigma its final form.
const foldCharacters = (text: string): string =>
  text.replace(/ς/g, "σ").replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

/** `text` with its case folded, each character still where the text has it. */
function foldCase(text: string): string {
  const lowered = foldCharacters(text.toLowerCase());
  if (lowered.length === text.length) return lowered;
  let folded = "";
  for (const character of text) {
    // The lower case of İ adds a combining dot. A longer lower case would move every later match.
    const low = foldCharacters(character.toLowerCase()).replace("i̇", "i");
    folded += low.length === character.length ? low : character;
  }
  return folded;
}

/** Where `query` starts in `text`, whatever its case. Two matches never share a character. */
export function occurrencesOf(text: string, query: string): number[] {
  const offsets: number[] = [];
  if (text === "" || query === "") return offsets;
  const inText = foldCase(text);
  const asked = foldCase(query);
  let cursor = 0;
  while (cursor <= inText.length - asked.length) {
    const offset = inText.indexOf(asked, cursor);
    if (offset === -1) break;
    offsets.push(offset);
    cursor = offset + asked.length;
  }
  return offsets;
}

/** What the find shortcut reads of a key press. */
export interface FindPress {
  readonly key: string;
  readonly code: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

/** Whether a key press is T3 Code's find shortcut, `mod+f`: Cmd+F on a Mac, Ctrl+F elsewhere. */
export function asksFind(press: FindPress, mac: boolean): boolean {
  const mod = mac ? press.metaKey && !press.ctrlKey : press.ctrlKey && !press.metaKey;
  // The key's place on the keyboard counts, so the shortcut is the same on an Arabic layout.
  const f = press.code === "KeyF" || press.key.toLowerCase() === "f";
  return mod && f && !press.altKey && !press.shiftKey;
}

/** The match `by` steps from `index` among `total`, around either end. */
export function stepIndex(index: number, total: number, by: number): number {
  if (total <= 0) return 0;
  const from = Math.min(Math.max(0, Math.trunc(index)), total - 1);
  return (((from + by) % total) + total) % total;
}

/**
 * One text node's share of a run of shown text: from `start` up to `end` of the run. `value` is
 * the node's own text, where a line break of two characters shows as the one space it counts as.
 */
export interface Piece {
  readonly start: number;
  readonly end: number;
  readonly value: string;
}

/** A match in a run: it starts at `from` of piece `first` and ends at `to` of piece `last`. */
export interface Place {
  readonly first: number;
  readonly from: number;
  readonly last: number;
  readonly to: number;
}

/** The first piece from `low` that ends past `position`, or at it when `inclusive`. */
function pieceAt(pieces: readonly Piece[], position: number, from: number, inclusive: boolean) {
  let low = from;
  let high = pieces.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const end = pieces[mid]?.end ?? 0;
    if (inclusive ? end >= position : end > position) high = mid;
    else low = mid + 1;
  }
  return low;
}

/** `position` of the run as a place in the piece's own text. */
function inPiece(piece: Piece, position: number): number {
  let raw = position - piece.start;
  let at = piece.value.indexOf("\r\n");
  while (at !== -1 && at < raw) {
    raw += 1;
    at = piece.value.indexOf("\r\n", at + 2);
  }
  return raw;
}

/** Where `length` characters at `offset` of a run lie in its pieces, or nothing past its end. */
export function placeIn(
  pieces: readonly Piece[],
  offset: number,
  length: number,
): Place | undefined {
  const first = pieceAt(pieces, offset, 0, false);
  const last = pieceAt(pieces, offset + length, first, true);
  const start = pieces[first];
  const end = pieces[last];
  if (start === undefined || end === undefined) return undefined;
  return { first, from: inPiece(start, offset), last, to: inPiece(end, offset + length) };
}
