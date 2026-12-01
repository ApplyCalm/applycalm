// The word-level before and after of a tailored line (ARCHITECTURE §7, step 3).

/** A run of words that both lines share, or that only the after line adds or only the before had. */
export interface Piece {
  readonly kind: "same" | "added" | "removed";
  readonly text: string;
}

// Words and the space between them are separate tokens, so the pieces rebuild each line exactly.
const tokens = (line: string): string[] => line.split(/(\s+)/u).filter((token) => token !== "");

/** For each pair of starting points, the length of the longest run of tokens both lines share. */
function sharedFrom(before: readonly string[], after: readonly string[]): number[][] {
  const table = Array.from({ length: before.length + 1 }, () =>
    Array.from({ length: after.length + 1 }, () => 0),
  );
  for (let i = before.length - 1; i >= 0; i -= 1) {
    const row = table[i] ?? [];
    const below = table[i + 1] ?? [];
    for (let j = after.length - 1; j >= 0; j -= 1)
      row[j] =
        before[i] === after[j] ? (below[j + 1] ?? 0) + 1 : Math.max(below[j] ?? 0, row[j + 1] ?? 0);
  }
  return table;
}

function push(pieces: Piece[], kind: Piece["kind"], text: string): void {
  const last = pieces.at(-1);
  if (last?.kind === kind) pieces[pieces.length - 1] = { kind, text: last.text + text };
  else pieces.push({ kind, text });
}

/** The pieces that turn `before` into `after`: what stays, what goes, and what comes in. */
export function wordDiff(before: string, after: string): Piece[] {
  const from = tokens(before);
  const to = tokens(after);
  const shared = sharedFrom(from, to);
  const pieces: Piece[] = [];
  let i = 0;
  let j = 0;
  while (i < from.length && j < to.length) {
    const word = from[i] ?? "";
    if (word === to[j]) {
      push(pieces, "same", word);
      i += 1;
      j += 1;
    } else if ((shared[i + 1]?.[j] ?? 0) >= (shared[i]?.[j + 1] ?? 0)) {
      push(pieces, "removed", word);
      i += 1;
    } else {
      push(pieces, "added", to[j] ?? "");
      j += 1;
    }
  }
  for (const word of from.slice(i)) push(pieces, "removed", word);
  for (const word of to.slice(j)) push(pieces, "added", word);
  return pieces;
}
