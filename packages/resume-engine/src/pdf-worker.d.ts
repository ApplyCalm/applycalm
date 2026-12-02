// PDF.js ships no types for its worker module. Only its message handler is used, and only to hand
// it back to PDF.js itself (extract.ts).
declare module "pdfjs-dist/legacy/build/pdf.worker.mjs" {
  export const WorkerMessageHandler: unknown;
}
