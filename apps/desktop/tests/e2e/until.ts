// A wait for something outside the page, such as a file or a request, which Playwright cannot see.
import { setImmediate } from "node:timers/promises";
import { STEP_MS } from "./app.ts";

/** Reads `look` until it gives something, or fails after STEP_MS. */
export async function until<T>(what: string, look: () => T | undefined | Promise<T | undefined>) {
  const deadline = Date.now() + STEP_MS;
  for (;;) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- one look after another
    const value = await look();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error(`No ${what} in time`);
    // oxlint-disable-next-line eslint/no-await-in-loop -- what the look waits for comes in between
    await setImmediate();
  }
}
