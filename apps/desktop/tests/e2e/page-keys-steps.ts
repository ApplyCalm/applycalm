// A person's keys in a page of the browser, as page-keys-main.ts presses them.
import { join } from "node:path";
import type { Page } from "playwright-core";
import { shownWhen, STEP_MS } from "./app.ts";
import { within } from "./waits.ts";

/** The app's main process, which also presses the keys `pressIn` asks for. */
export const MAIN = { main: join(import.meta.dirname, "page-keys-main.ts") };

/** Waits until the page has drawn its first words, since Chromium drops every key before that. */
export const drawn = (tab: Page) =>
  within(
    tab.evaluate(async () => {
      await new Promise<void>((done) => {
        new PerformanceObserver((list) => {
          if (list.getEntriesByName("first-contentful-paint").length > 0) done();
        }).observe({ type: "paint", buffered: true });
      });
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    }),
    "The page drew no words",
  );

/** Asks the app's own main process for a person's press in the page, as "C mod" for Cmd+C. */
export const pressIn = (tab: Page) => (keys: string) =>
  tab.evaluate((asked) => {
    console.log(`press ${asked}`);
  }, keys);

/** Has the page note the keys it hears. */
export const notes = (tab: Page) =>
  tab.evaluate(() => {
    window.addEventListener("keydown", ({ code }) => {
      document.body.dataset["pressed"] = `${document.body.dataset["pressed"] ?? ""} ${code}`;
    });
  });
/** Answers once the page heard the key `code`, which the app hears before it. */
export const hears = (tab: Page, code: string) =>
  shownWhen(
    tab,
    ({ wanted }) => document.body.dataset["pressed"]?.split(" ").at(-1) === wanted,
    { wanted: code },
    { timeout: STEP_MS },
  );

/** Copies, zooms out and goes back to the actual size. Nothing is selected, so no clipboard changes. */
export async function copiesAndZooms(tab: Page): Promise<void> {
  const press = pressIn(tab);
  for (const [keys, code] of [
    ["C mod", "KeyC"],
    ["- mod", "Minus"],
    ["0 mod", "Digit0"],
  ] as const) {
    await press(keys);
    await hears(tab, code);
  }
}
