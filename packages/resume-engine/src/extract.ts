// The text of a CV the person imports, read on their computer (ARCHITECTURE §7, step 1). The file
// comes from outside the app; PDF.js 6 compiles no code from a file, and loads no system fonts here.
// An import cannot bring in a file that declares an untyped module, and every project that
// compiles this file needs that declaration, so it is referenced here.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./pdf-worker.d.ts" />
import mammoth from "mammoth";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { WorkerMessageHandler } from "pdfjs-dist/legacy/build/pdf.worker.mjs";

// PDF.js runs its worker in this thread when it finds it on globalThis. Without this it imports
// pdf.worker.mjs from beside the code, a file a bundled main process does not have.
Object.assign(globalThis, { pdfjsWorker: { WorkerMessageHandler } });

export type CvKind = "pdf" | "docx";

export interface CvFile {
  readonly kind: CvKind;
  readonly bytes: Uint8Array;
}

/** A run of text PDF.js found on a page, where it sits, and whether its line ends after it. */
interface Run {
  readonly text: string;
  readonly rtl: boolean;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly size: number;
  readonly end: boolean;
}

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

/**
 * The line's runs in reading order. PDF.js lists an Arabic line's runs from left to right, so it is
 * read from the right, and a stretch of left-to-right runs inside it keeps its own order.
 */
function inReadingOrder(line: readonly Run[]): Run[] {
  const rtl = line.filter((run) => run.rtl).length;
  if (rtl * 2 <= line.length) return [...line];
  const fromRight = line.toSorted((a, b) => b.x - a.x);
  const ordered: Run[] = [];
  let stretch: Run[] = [];
  for (const run of fromRight) {
    if (!run.rtl && run.text.trim() !== "") stretch.push(run);
    else {
      ordered.push(...stretch.toReversed(), run);
      stretch = [];
    }
  }
  return [...ordered, ...stretch.toReversed()];
}

// Words in a PDF are often runs with a gap and no space between them: a gap wider than this share
// of the type's size is a space.
const WORD_GAP = 0.15;

function lineText(line: readonly Run[]): string {
  let text = "";
  let previous: Run | undefined;
  for (const run of inReadingOrder(line)) {
    const gap =
      previous === undefined
        ? 0
        : Math.max(previous.x - (run.x + run.width), run.x - (previous.x + previous.width));
    const spaced = /\s$/.test(text) || /^\s/.test(run.text);
    if (previous !== undefined && !spaced && gap > WORD_GAP * run.size) text += " ";
    text += run.text;
    previous = run;
  }
  return text;
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  // PDF.js takes the bytes it is given, so it gets a copy and the caller keeps theirs.
  const task = getDocument({
    data: bytes.slice(),
    disableFontFace: true,
    useSystemFonts: false,
    stopAtErrors: true,
  });
  try {
    const document = await task.promise;
    const pages: string[] = [];
    for (let number = 1; number <= document.numPages; number += 1) {
      const { items } = await (await document.getPage(number)).getTextContent();
      // NFKC turns Arabic presentation forms, which PDFs often hold, back into plain letters.
      const runs = items.flatMap((item) =>
        "str" in item
          ? [
              {
                text: item.str.normalize("NFKC"),
                rtl: item.dir === "rtl",
                x: Number(item.transform[4]),
                y: Number(item.transform[5]),
                width: item.width,
                size: Math.max(item.height, 1),
                end: item.hasEOL,
              },
            ]
          : [],
      );
      pages.push(linesOf(runs).map(lineText).join("\n"));
    }
    return pages.join("\n\n");
  } finally {
    await task.destroy();
  }
}

/** The CV's text, a line for each line of the page or paragraph of the document. */
export async function textOf(file: CvFile): Promise<string> {
  if (file.kind === "pdf") return pdfText(file.bytes);
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(file.bytes) });
  return value;
}
