// The saved CV's PDF as the page draws it (browser-panels.md rows 302 to 304), with PDF.js as T3
// Code's viewer uses it. Its worker runs in this thread, as in extract.ts, so the page's content
// policy needs no worker script, and with no WebAssembly it needs no wasm either.
import { getDocument, type PDFDocumentLoadingTask } from "pdfjs-dist";
import { WorkerMessageHandler } from "pdfjs-dist/build/pdf.worker.mjs";

Object.assign(globalThis, { pdfjsWorker: { WorkerMessageHandler } });

export { TextLayer, type PDFDocumentProxy, type PDFPageProxy } from "pdfjs-dist";

/** Opens a PDF from its bytes, with its password if it has one. PDF.js takes the bytes it is given, so it gets a copy. */
export function openPdf(bytes: Uint8Array, password?: string): PDFDocumentLoadingTask {
  return getDocument({
    data: bytes.slice(),
    ...(password === undefined ? {} : { password }),
    useWasm: false,
    useWorkerFetch: false,
    useSystemFonts: false,
    disableWorkerRendering: true,
    stopAtErrors: true,
  });
}
