// Opens a PDF for the viewer. One worker reads the file and another paints it, so a damaged PDF
// never holds the page's own thread. Both are the app's own files, as the content policy asks.
import {
  getDocument,
  GlobalWorkerOptions,
  OPENING,
  type PDFDocumentLoadingTask,
  PDFWorker,
} from "@applycalm/resume-engine/pdf-view";

interface OpenedPdf {
  readonly task: PDFDocumentLoadingTask;
  /** Ends both workers, whatever they are at. */
  readonly close: () => void;
}

/** `failed` hears of a worker that stopped, after which nothing more comes of the PDF. */
export function openPdf(bytes: Uint8Array, failed: (error: Error) => void): OpenedPdf {
  const reader = new Worker(new URL("@applycalm/resume-engine/pdf-reader", import.meta.url), {
    type: "module",
  });
  const painter = new Worker(new URL("@applycalm/resume-engine/pdf-painter", import.meta.url), {
    type: "module",
  });
  for (const worker of [reader, painter])
    worker.addEventListener("error", ({ message }) => failed(new Error(message)));
  // PDF.js takes its painter from here alone, as it opens a document. Without one it paints in the page.
  GlobalWorkerOptions.rendererPorts = [painter];
  const worker = PDFWorker.create({ port: reader });
  // PDF.js takes the bytes it is given, so it gets a copy.
  const task = getDocument({ ...OPENING, data: bytes.slice(), worker });
  const close = () => {
    void task.destroy();
    reader.terminate();
    painter.terminate();
  };
  return { task, close };
}
