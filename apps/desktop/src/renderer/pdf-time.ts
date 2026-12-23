// The time a PDF may take in the page's workers, as long as the main process gives a document
// (document-reader.ts). PDF.js can work without end on a damaged one.
export const PDF_MS = 15_000;

/** What `work` gives, or a failure once it took too long. The caller then ends the worker. */
export async function inTime<T>(work: Promise<T>): Promise<T> {
  const { promise: late, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(() => reject(new Error("The PDF took too long.")), PDF_MS);
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}
