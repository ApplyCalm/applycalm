// A PDF page's text in reading order. The CV import (extract.ts) and find in the PDF the app shows
// both read a page through this, so find matches the words the import reads.

/** A text item of a page, as PDF.js's getTextContent gives it, with where it sits. */
export interface PdfTextItem {
  readonly str: string;
  readonly dir: string;
  readonly transform: readonly number[];
  readonly width: number;
  readonly height: number;
  readonly hasEOL: boolean;
}

/** A piece of a page's text and the item it came from, or -1 for a space or line end the reading adds. */
export interface PdfPiece {
  readonly text: string;
  readonly item: number;
}

interface Run {
  readonly item: number;
  readonly text: string;
  readonly rtl: boolean;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly size: number;
  readonly end: boolean;
}

/** The items that hold text, as PDF.js's text layer draws one span for each. */
export const textItemsOf = (
  items: readonly (PdfTextItem | { readonly type: string })[],
): PdfTextItem[] => items.flatMap((item) => ("str" in item ? [item] : []));

const runOf = (item: PdfTextItem, at: number): Run => ({
  item: at,
  text: item.str,
  rtl: item.dir === "rtl",
  x: item.transform[4] ?? 0,
  y: item.transform[5] ?? 0,
  width: item.width,
  size: Math.max(item.height, 1),
  end: item.hasEOL,
});

/** The runs, cut into lines where PDF.js ends one or where the text moves to another height. */
function linesOf(runs: readonly Run[]): Run[][] {
  const lines: Run[][] = [];
  let line: Run[] = [];
  for (const run of runs) {
    const last = line.at(-1);
    if (last !== undefined && Math.abs(run.y - last.y) > last.size / 2) {
      lines.push(line);
      line = [];
    }
    line.push(run);
    if (run.end) {
      lines.push(line);
      line = [];
    }
  }
  return line.length === 0 ? lines : [...lines, line];
}

// Figures count as left to right, so a phone number split into runs keeps its order. A space, a
// mark or a stop has no direction of its own.
const sideOf = (run: Run): "rtl" | "ltr" | "none" => {
  if (/\p{L}/u.test(run.text)) return run.rtl ? "rtl" : "ltr";
  return /\p{N}/u.test(run.text) ? "ltr" : "none";
};

/** The space between two runs on a line, below zero where they overlap. */
const apart = (a: Run, b: Run) => Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width));

// Runs of the other direction closer than this share of the type's size are one stretch of it, as
// a phone number's figures are. Further apart they are two, as an email beside a phone number.
const TOUCH = 0.5;

/**
 * The line's runs in reading order. A line of mostly right-to-left runs reads from the right, by
 * each run's right edge, so a mark comes after the letter it sits on. Each stretch of the other
 * direction in a line keeps its own order, with the spaces and marks inside it.
 */
function inReadingOrder(line: readonly Run[]): Run[] {
  const fromRight = line.filter((run) => run.rtl).length * 2 > line.length;
  const visual = fromRight ? line.toSorted((a, b) => b.x + b.width - (a.x + a.width)) : line;
  const other = fromRight ? "ltr" : "rtl";
  const ordered: Run[] = [];
  let stretch: Run[] = [];
  let pending: Run[] = [];
  const flush = (): void => {
    ordered.push(...stretch.toReversed(), ...pending);
    stretch = [];
    pending = [];
  };
  for (const run of visual) {
    const side = sideOf(run);
    const last = stretch.at(-1);
    if (side === other) {
      if (last !== undefined && apart(last, run) > TOUCH * Math.max(last.size, run.size)) flush();
      stretch.push(...pending, run);
      pending = [];
    } else if (side === "none" && last !== undefined) pending.push(run);
    else {
      flush();
      ordered.push(run);
    }
  }
  flush();
  return ordered;
}

// Words in a PDF are often runs with a gap and no space between them: a gap wider than this share
// of the type's size is a space, and a blank run narrower than it is none.
const WORD_GAP = 0.15;

function linePieces(line: readonly Run[]): PdfPiece[] {
  const size = Math.max(...line.map((run) => run.size));
  const pieces: PdfPiece[] = [];
  let text = "";
  let previous: Run | undefined;
  for (const run of inReadingOrder(line)) {
    if (run.text.trim() === "" && run.width < WORD_GAP * size) continue;
    const spaced = /\s$/.test(text) || /^\s/.test(run.text);
    if (previous !== undefined && !spaced && apart(previous, run) > WORD_GAP * run.size)
      pieces.push({ text: " ", item: -1 });
    pieces.push({ text: run.text, item: run.item });
    text += run.text;
    previous = run;
  }
  return pieces;
}

/** A page's text in the order a person reads it, with a line end between its lines. */
export function pdfReading(items: readonly PdfTextItem[]): PdfPiece[] {
  return linesOf(items.map(runOf)).flatMap((line, at) =>
    at === 0 ? linePieces(line) : [{ text: "\n", item: -1 }, ...linePieces(line)],
  );
}
