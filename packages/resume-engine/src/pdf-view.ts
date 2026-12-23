// A PDF as the app's page opens it (browser-panels.md rows 302 to 304), with PDF.js as T3 Code's
// viewer uses it. With no WebAssembly it needs no wasm in the page's content policy.
export {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
  type PDFPageProxy,
  PDFWorker,
  TextLayer,
} from "pdfjs-dist";

/** How the page opens every PDF: with nothing from elsewhere, and no guess at a broken part. */
export const OPENING = {
  useWasm: false,
  useWorkerFetch: false,
  useSystemFonts: false,
  stopAtErrors: true,
} as const;
