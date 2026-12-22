// Keeps a picture of each page of the app as a test leaves it. A run's folder outlives the run only
// when a test failed (app.ts), so CI can hand over what the failed test last saw.
import { writeFileSync } from "node:fs";
import type { Browser } from "playwright-core";

const PICTURE_MS = 5_000;

/** Saves the pages as `<name>-closed-1.png` and on, or as text why one gave no picture. */
export async function keepPictures(browser: Browser | undefined, name: string): Promise<void> {
  if (browser?.isConnected() !== true) return;
  const pages = browser.contexts().flatMap((context) => context.pages());
  for (const [index, page] of pages.entries()) {
    const file = `${name}-closed-${index + 1}`;
    try {
      await page.screenshot({ path: `${file}.png`, timeout: PICTURE_MS });
    } catch (error) {
      writeFileSync(`${file}.txt`, `${page.url()} gave no picture: ${String(error)}\n`);
    }
  }
}
