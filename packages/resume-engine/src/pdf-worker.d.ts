// PDF.js ships no types for its worker module. Only its message handler is used, and only to hand
// it back to PDF.js itself (extract.ts and pdf-lock.ts).
declare module "pdfjs-dist/legacy/build/pdf.worker.mjs" {
  export const WorkerMessageHandler: unknown;
}

// The same for the build the page draws with (pdf-lock.ts and pdf-reader.ts).
declare module "pdfjs-dist/build/pdf.worker.mjs" {
  export const WorkerMessageHandler: unknown;
}

// Its painter exports nothing (pdf-painter.ts).
declare module "pdfjs-dist/build/pdf.renderer.mjs";
