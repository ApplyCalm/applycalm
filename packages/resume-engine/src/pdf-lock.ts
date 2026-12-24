// A PDF locked with a password, read in a worker of the app's own page. The password goes to PDF.js
// there and nowhere else: to no other process, no file, no log and no AI provider.
import { WorkerMessageHandler } from "pdfjs-dist/build/pdf.worker.mjs";
import { isBrokenPdf, wordsOf } from "./pdf-text.ts";
import { getDocument, OPENING } from "./pdf-view.ts";

// This runs in a worker already, so PDF.js needs no other one.
Object.assign(globalThis, { pdfjsWorker: { WorkerMessageHandler } });

/** Opens `bytes` in this very thread. PDF.js takes the bytes it is given, so it gets a copy. */
export const opening = (bytes: Uint8Array, password?: string) =>
  getDocument({
    ...OPENING,
    data: bytes.slice(),
    disableWorkerRendering: true,
    ...(password === undefined ? {} : { password }),
  });

const asksPassword = (error: unknown): boolean =>
  error instanceof Error && error.name === "PasswordException";

/** Whether `bytes` are a PDF that opens only with a password. A damaged one is not locked. */
export async function isLocked(bytes: Uint8Array): Promise<boolean> {
  const task = opening(bytes);
  try {
    await task.promise;
    return false;
  } catch (error) {
    if (!isBrokenPdf(error)) throw error;
    return asksPassword(error);
  } finally {
    await task.destroy();
  }
}

type Unlocked =
  | { readonly text: string }
  | { readonly reason: "password" | "unreadable" | "noText" | "longText" };

/**
 * The text of the locked PDF `bytes`, or why there is none: a wrong password, a file that cannot be
 * read, one of pictures alone, or more than `most` characters.
 */
export async function unlockedText(
  bytes: Uint8Array,
  password: string,
  most: number,
): Promise<Unlocked> {
  const task = opening(bytes, password);
  try {
    const text = await wordsOf(await task.promise, most);
    if (text.trim() === "") return { reason: "noText" };
    return text.length > most ? { reason: "longText" } : { text };
  } catch (error) {
    if (!isBrokenPdf(error)) throw error;
    return { reason: asksPassword(error) ? "password" : "unreadable" };
  } finally {
    await task.destroy();
  }
}
