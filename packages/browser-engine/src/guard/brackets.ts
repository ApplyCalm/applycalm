// Reads the brackets in a field's words, for sensitive.ts.

/** `text` with each bracket that holds no word, as "Residence ()" and "(( ))" do, read as a space. */
export function lessEmptyBrackets(text: string): string {
  const out: string[] = [];
  // Where each bracket still open starts in `out`, and whether it holds a word yet.
  const open: { at: number; empty: boolean }[] = [];
  for (const char of text) {
    const last = open.at(-1);
    if (char === ")" && last?.empty === true) {
      open.pop();
      out.length = last.at;
      out.push(" ");
    } else {
      if (char === ")") open.pop();
      if (!/[\s(]/u.test(char)) holdsWord(open);
      if (char === "(") open.push({ at: out.length, empty: true });
      out.push(char);
    }
  }
  return out.join("");
}

/** Marks the brackets still open as holding a word, from the innermost out to one that does. */
function holdsWord(open: readonly { empty: boolean }[]): void {
  for (let at = open.length - 1; at >= 0; at -= 1) {
    const bracket = open[at];
    if (bracket === undefined || !bracket.empty) return;
    bracket.empty = false;
  }
}
