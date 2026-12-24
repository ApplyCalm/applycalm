// The text of an open PDF, page by page. The CV import reads it with one build of PDF.js
// (extract.ts) and the page with the other (pdf-lock.ts), so this names only what both give.
import { pdfReading, type PdfTextItem, textItemsOf } from "./pdf-lines.ts";

interface OpenPage {
  readonly getTextContent: () => Promise<{
    readonly items: readonly (PdfTextItem | { readonly type: string })[];
  }>;
}

interface OpenPdf {
  readonly numPages: number;
  readonly getPage: (number: number) => Promise<OpenPage>;
}

/** The text of `page` in reading order. */
export async function pageWords(page: OpenPage): Promise<string> {
  const { items } = await page.getTextContent();
  // NFKC turns Arabic presentation forms, which PDFs often hold, back into plain letters.
  return pdfReading(textItemsOf(items))
    .map((piece) => piece.text.normalize("NFKC"))
    .join("");
}

/** The text of `document`. It stops after the page that takes it past `most` characters. */
export async function wordsOf(document: OpenPdf, most = Infinity): Promise<string> {
  let words = "";
  for (let number = 1; number <= document.numPages && words.length <= most; number += 1) {
    words += (number === 1 ? "" : "\n\n") + (await pageWords(await document.getPage(number)));
  }
  return words;
}

// PDF.js's errors for a PDF that is damaged or locked with a password. Any other error, such as a
// missing worker, is the app's own and rises.
const BROKEN: ReadonlySet<string> = new Set(["InvalidPDFException", "PasswordException"]);

/** Whether PDF.js failed for what the file is. */
export function isBrokenPdf(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (BROKEN.has(error.name)) return true;
  // PDF.js wraps page format errors when they cross its worker boundary.
  return (
    error.name === "UnknownErrorException" &&
    "details" in error &&
    typeof error.details === "string" &&
    error.details.startsWith("FormatError:")
  );
}
