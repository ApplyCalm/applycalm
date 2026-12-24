// The quotes of a message: words of the agent's the person answers, as T3 Code's "Cite" takes them
// into its composer. The box holds plain text, so a quote is its lines after "> ", which goes
// wherever the words go: a queued message, one sent into a turn, a copy.

const LINE = /^>(?: |$)/;

/** The draft with `text` quoted after it, and an empty line under that for the comment. */
export function withQuote(draft: string, text: string): string {
  const lines = text.trim().split(/\r?\n/u);
  const quote = lines.map((line) => (line.trim() === "" ? ">" : `> ${line}`)).join("\n");
  const before = draft.trim() === "" ? "" : `${draft.trimEnd()}\n\n`;
  return `${before}${quote}\n\n`;
}

export interface Part {
  readonly quote: boolean;
  readonly text: string;
}

/** A message's quotes and the words between them, in order. */
export function partsOf(message: string): readonly Part[] {
  const lines = message.split("\n");
  if (!lines.some((line) => LINE.test(line))) return [{ quote: false, text: message }];
  const parts: { quote: boolean; lines: string[] }[] = [];
  for (const line of lines) {
    const quote = LINE.test(line);
    const last = parts.at(-1);
    const words = quote ? line.replace(LINE, "") : line;
    if (last?.quote === quote) last.lines.push(words);
    else parts.push({ quote, lines: [words] });
  }
  const written = parts
    .map(({ quote, lines: held }) => ({ quote, text: held.join("\n").trim() }))
    .filter(({ text }) => text !== "");
  // A message of nothing but ">" would show as an empty bubble.
  return written.length > 0 ? written : [{ quote: false, text: message }];
}

/** What the person wrote under the quotes, or the quotes of a message that holds nothing else. */
export function ownWords(message: string): string {
  const parts = partsOf(message);
  const own = parts.filter(({ quote }) => !quote);
  return (own.length > 0 ? own : parts).map(({ text }) => text).join("\n\n");
}
