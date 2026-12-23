// A wait for something outside the page, such as a file or a request, which Playwright cannot see.
import { setImmediate } from "node:timers/promises";
import { STEP_MS } from "./app.ts";

/** Reads `look` until it gives something, or fails after STEP_MS. */
export async function until<T>(what: string, look: () => T | undefined | Promise<T | undefined>) {
  const deadline = Date.now() + STEP_MS;
  const found = async (): Promise<T> => {
    const value = await look();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error(`No ${what} in time`);
    await setImmediate();
    return found();
  };
  return found();
}
