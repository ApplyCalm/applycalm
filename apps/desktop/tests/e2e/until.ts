// A wait for something outside the page, such as a file or a request, which Playwright cannot see.
import { setImmediate } from "node:timers/promises";
import { STEP_MS } from "./app.ts";

/** Reads `look` until it gives something, or fails after STEP_MS, also when a look never ends. */
export async function until<T>(what: string, look: () => T | undefined | Promise<T | undefined>) {
  const { promise: late, reject } = Promise.withResolvers<never>();
  const deadline = Date.now() + STEP_MS;
  const timer = setTimeout(() => reject(new Error(`No ${what} in time`)), STEP_MS);
  const looks = async (): Promise<T> => {
    while (Date.now() < deadline) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- one look after another
      const value = await look();
      if (value !== undefined) return value;
      // oxlint-disable-next-line eslint/no-await-in-loop -- what the look waits for comes in between
      await setImmediate();
    }
    return late;
  };
  try {
    return await Promise.race([looks(), late]);
  } finally {
    clearTimeout(timer);
  }
}
