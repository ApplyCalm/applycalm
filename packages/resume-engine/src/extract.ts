// The text of a CV the person imports, read on their computer (ARCHITECTURE §7, step 1). The file
// comes from outside the app; PDF.js 6 compiles no code from a file, and loads no system fonts here.
// An import cannot bring in a file that declares an untyped module, and every project that
// compiles this file needs that declaration, so it is referenced here.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./pdf-worker.d.ts" />
import mammoth from "mammoth";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { WorkerMessageHandler } from "pdfjs-dist/legacy/build/pdf.worker.mjs";
import { pdfReading, textItemsOf } from "./pdf-lines.ts";
export { docxSize } from "./zip.ts";

// PDF.js runs its worker in this thread when it finds it on globalThis. Without this it imports
// pdf.worker.mjs from beside the code, a file a bundled main process does not have.
Object.assign(globalThis, { pdfjsWorker: { WorkerMessageHandler } });

export type CvKind = "pdf" | "docx";

export interface CvFile {
  readonly kind: CvKind;
  readonly bytes: Uint8Array;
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
      const pieces = pdfReading(textItemsOf(items));
      pages.push(pieces.map((piece) => piece.text.normalize("NFKC")).join(""));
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
