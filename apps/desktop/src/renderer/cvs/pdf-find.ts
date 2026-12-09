// Find in PDF, as T3 Code's pdfLayout.ts finds: a match ignores case, reads each run of spaces and
// line ends as one space, and drops a hyphen that ends a line between letters. NFKC also reads
// the printed forms of Arabic letters a PDF can hold as the letters a person types.

/** A run of a page's text, and the direction PDF.js read it in. A line end is a run of "\n". */
export interface PdfRun {
  readonly text: string;
  readonly dir: string;
}

// Figures count as left to right, so a phone number split into runs keeps its order.
const sideOf = (run: PdfRun) => {
  if (/\p{L}/u.test(run.text)) return run.dir === "rtl" ? "rtl" : "ltr";
  return /\p{N}/u.test(run.text) ? "ltr" : "weak";
};

/** Where a stretch of `side`'s runs that starts at `from` ends, over runs of neither side. */
function stretchEnd(runs: readonly PdfRun[], line: readonly number[], side: string, from: number) {
  let end = from;
  for (let at = from + 1; at < line.length; at++) {
    const next = sideOf(runs[line[at] ?? 0] ?? { text: "", dir: "" });
    if (next === side) end = at;
    else if (next !== "weak") break;
  }
  return end;
}

// PDF.js gives a line's runs from its left end. A line of more right-to-left letters reads from
// the right, with each stretch of left-to-right runs in it read from the left, and the reverse.
// The CV import's extract.ts orders runs by where they sit; the text layer's spans don't say.
function lineOrder(runs: readonly PdfRun[], line: readonly number[]): number[] {
  const count = (side: string) =>
    line.reduce((sum, at) => {
      const run = runs[at] ?? { text: "", dir: "" };
      return sideOf(run) === side ? sum + (run.text.match(/\p{L}/gu)?.length ?? 0) : sum;
    }, 0);
  const fromRight = count("rtl") > count("ltr");
  const visual = fromRight ? line.toReversed() : line;
  const other = fromRight ? "ltr" : "rtl";
  const order: number[] = [];
  for (let at = 0; at < visual.length; at++) {
    const opens = sideOf(runs[visual[at] ?? 0] ?? { text: "", dir: "" }) === other;
    const last = opens ? stretchEnd(runs, visual, other, at) : at;
    order.push(...visual.slice(at, last + 1).toReversed());
    at = last;
  }
  return order;
}

/** The indices of a page's runs in the order a person reads them. */
function readingOrder(runs: readonly PdfRun[]): number[] {
  const order: number[] = [];
  let line: number[] = [];
  runs.forEach((run, at) => {
    if (run.text !== "\n") {
      line.push(at);
      return;
    }
    order.push(...lineOrder(runs, line), at);
    line = [];
  });
  return [...order, ...lineOrder(runs, line)];
}

/** A page's text in reading order, from PDF.js's text items, with a line end where the PDF ends one. */
export function pdfPageText(
  items: readonly ({ str: string; dir: string; hasEOL: boolean } | { type: string })[],
): string {
  const runs = items.flatMap((item) => {
    if (!("str" in item)) return [];
    const run = { text: item.str, dir: item.dir };
    return item.hasEOL ? [run, { text: "\n", dir: "ltr" }] : [run];
  });
  return readingOrder(runs)
    .map((at) => runs[at]?.text ?? "")
    .join("");
}

// A typed straight quote finds a curly one. Final sigma folds to σ, as lowercasing a whole page
// turns a word-final Σ into ς but a lone run's into σ.
function fold(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ς/g, "σ")
    .replace(/[‘-‛]/g, "'")
    .replace(/[“-‟]/g, '"');
}

const needleOf = (query: string) => fold(query).replace(/\s+/g, " ");
const letters = (...chars: (string | undefined)[]) =>
  chars.every((char) => /\p{L}/u.test(char ?? ""));

/** The searched text of a page's runs, and for each of its characters the run it came from. */
function findText(runs: readonly string[]) {
  const chars = runs.flatMap((run, index) =>
    Array.from(fold(run), (char) => ({ char, run: index })),
  );
  let text = "";
  const owner: number[] = [];
  for (let index = 0; index < chars.length; index++) {
    const { char, run } = chars[index] ?? { char: "", run: 0 };
    const next = chars[index + 1]?.char ?? "";
    if (/\s/.test(char)) {
      if (text.endsWith(" ")) continue;
      text += " ";
      owner.push(run);
    } else if (char === "-" && next === "\n" && letters(text.at(-1), chars[index + 2]?.char)) {
      index++;
    } else {
      text += char;
      for (let unit = 0; unit < char.length; unit++) owner.push(run);
    }
  }
  return { text, owner };
}

/** Whether a page's text holds `query`, by the rules the marks follow. */
export function pdfFindIncludes(text: string, query: string): boolean {
  const needle = needleOf(query);
  if (!needle.trim()) return false;
  return fold(text)
    .replace(/(\p{L})-\n(?=\p{L})/gu, "$1")
    .replace(/\s+/g, " ")
    .includes(needle);
}

/** Which of a page's runs hold part of a match, as PDF.js may split a word across runs. */
export function pdfFindMatchRuns(runs: readonly PdfRun[], query: string): boolean[] {
  const order = readingOrder(runs);
  const { text, owner } = findText(order.map((at) => runs[at]?.text ?? ""));
  const needle = needleOf(query);
  const hits = runs.map(() => false);
  if (!needle.trim()) return hits;
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + needle.length))
    for (let index = at; index < at + needle.length; index++)
      hits[order[owner[index] ?? 0] ?? 0] = true;
  return hits;
}
