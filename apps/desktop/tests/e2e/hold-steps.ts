// Holds back the main process's answer to one call of the page, in an app that starts with
// limit-main.ts, so a test can act before it comes.
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { until } from "./until.ts";
import { askedAt, GIVES, HOLDS } from "./wake-words.ts";

const says = (page: Page, words: string) =>
  page.evaluate((said) => {
    console.log(said);
  }, words);

let holds = 0;

/**
 * Holds each answer on `channel` until `gives`. It is then `answer`, or without one what the app
 * itself answers. `data` is the app's folder, where the main process says that it holds. It gives
 * what waits until a call is held.
 */
export async function holdsAnswer(page: Page, data: string, channel: string, answer?: unknown) {
  holds += 1;
  const at = join(data, `held-${holds}`);
  await says(
    page,
    HOLDS + JSON.stringify({ channel, at, ...(answer === undefined ? {} : { answer }) }),
  );
  // The page's words and its calls go separate ways, so a call could arrive before the words do.
  await until("the main process to hold", () => existsSync(at) || undefined);
  return () => until("a held call", () => existsSync(askedAt(at)) || undefined);
}

/** Gives the answers held on `channel`, and holds no later one back. */
export const givesAnswer = (page: Page, channel: string) => says(page, GIVES + channel);
