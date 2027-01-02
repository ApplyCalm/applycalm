// How a test quits the app on Windows, which has no signal that asks: each one ends a program at
// once. DevTools asks there, and Electron quits as for the menu's Quit.
import type { Browser } from "playwright-core";
import { answerBox, boxSays } from "./box-file.ts";

/** Asks the app of `browser` on `userData` to quit, and says whether it was `over` within `ms`. */
export async function quitsWhenAsked(
  browser: Browser,
  userData: string,
  over: () => boolean,
  ms: number,
): Promise<boolean> {
  const session = await browser.newBrowserCDPSession();
  // Electron answers this with its end alone.
  session.send("Browser.close").catch(() => undefined);
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const end = Date.now() + ms;
  const looking = setInterval(() => {
    if (over()) return resolve(true);
    if (Date.now() > end) return resolve(false);
    // A Quit asks about work it would lose, where a signal does not. The second button quits.
    if (boxSays(userData) !== undefined) answerBox(userData, 1);
  }, 50);
  try {
    return await promise;
  } finally {
    clearInterval(looking);
  }
}
