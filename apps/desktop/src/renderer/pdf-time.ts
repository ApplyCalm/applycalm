// The time a PDF may take in the page's workers, as long as the main process gives a document
// (document-reader.ts). PDF.js can work without end on a damaged one.
export const PDF_MS = 15_000;

const tooLong = () => new Error("The PDF took too long.");

/** What `work` gives, or a failure once it took too long. The caller then ends the worker. */
export async function inTime<T>(work: Promise<T>): Promise<T> {
  const { promise: late, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(() => reject(tooLong()), PDF_MS);
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Like `inTime` for work that paints. Chromium paints nothing in a hidden window, so that time is free. */
export async function inVisibleTime<T>(work: Promise<T>): Promise<T> {
  const { promise: late, reject } = Promise.withResolvers<never>();
  let left = PDF_MS;
  let running: { readonly timer: number; readonly since: number } | undefined;
  const pause = () => {
    if (running === undefined) return;
    window.clearTimeout(running.timer);
    left -= performance.now() - running.since;
    running = undefined;
  };
  const turn = () => {
    pause();
    if (document.visibilityState === "hidden") return;
    const timer = window.setTimeout(() => reject(tooLong()), left);
    running = { timer, since: performance.now() };
  };
  document.addEventListener("visibilitychange", turn);
  turn();
  try {
    return await Promise.race([work, late]);
  } finally {
    document.removeEventListener("visibilitychange", turn);
    pause();
  }
}
