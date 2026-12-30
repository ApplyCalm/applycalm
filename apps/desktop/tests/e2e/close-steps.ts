// The window closed while the app goes on, as an end-to-end test does it (close-main.ts), and the
// icon that stands for the app until the window is open again.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { heldIn, pressInBox } from "./box-file.ts";
import { CLOSE } from "./close-words.ts";
import type { Say } from "./messages.ts";
import { HERE } from "./phone-steps.ts";
import { until } from "./until.ts";

export const NAMES = { product: "ApplyCalm" };

/** How an app starts whose window the test closes. */
export const AWAY = { ...HERE, main: join(import.meta.dirname, "close-main.ts") };

export const says = (page: Page, words: string) =>
  page.evaluate((said) => console.info(said), words);
export const closeWindow = (page: Page) => says(page, CLOSE);

/** What the icon of the app on `folder` offers, or undefined while it shows none. */
export const iconOf = (folder: string) => heldIn(folder, "app-icon");
export const iconShown = (folder: string) => until("icon", () => iconOf(folder));

export const iconGone = (folder: string) =>
  until("end of the icon", () => iconOf(folder) === undefined || undefined);
export const pressIcon = (folder: string, item: "open" | "quit") =>
  writeFileSync(join(folder, "icon-press"), item);

/** Closes the window for the first time with Phone access on, and presses the box's button. */
export async function firstClose(
  page: Page,
  say: Say,
  folder: string,
  button: 0 | 1,
): Promise<void> {
  await closeWindow(page);
  await pressInBox(folder, say("closing.titlePhones", NAMES), button);
}
