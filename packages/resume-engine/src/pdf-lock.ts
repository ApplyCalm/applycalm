// A PDF locked with a password, opened in the app's own page. The password goes to PDF.js there and
// nowhere else: to no other process, no file, no log and no AI provider.
import { isBrokenPdf, wordsOf } from "./pdf-text.ts";
import { openPdf } from "./pdf-view.ts";

const asksPassword = (error: unknown): boolean =>
  error instanceof Error && error.name === "PasswordException";

/** Whether `bytes` are a PDF that opens only with a password. A damaged one is not locked. */
export async function isLocked(bytes: Uint8Array): Promise<boolean> {
  const task = openPdf(bytes);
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
 * read, one of pictures alone, or more than `most` characters. It is undefined once `signal` stops it.
 */
export async function unlockedText(
  bytes: Uint8Array,
  password: string,
  { most, signal }: { readonly most: number; readonly signal: AbortSignal },
): Promise<Unlocked | undefined> {
  const task = openPdf(bytes, password);
  const stop = () => void task.destroy();
  signal.addEventListener("abort", stop);
  try {
    const text = await wordsOf(await task.promise, most);
    if (text.trim() === "") return { reason: "noText" };
    return text.length > most ? { reason: "longText" } : { text };
  } catch (error) {
    if (signal.aborted) return undefined;
    if (!isBrokenPdf(error)) throw error;
    return { reason: asksPassword(error) ? "password" : "unreadable" };
  } finally {
    signal.removeEventListener("abort", stop);
    await task.destroy();
  }
}
