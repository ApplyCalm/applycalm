// What the end-to-end tests of a CV built with the agent press and look at (cv-build.e2e.ts,
// cv-build-states.e2e.ts).
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import type { RunningApp } from "./app.ts";
import type { Language } from "./find-jobs-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import type { Say } from "./messages.ts";

export const main = (page: Page) => page.locator("main");
export const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
export const link = (page: Page, name: string) =>
  main(page).getByRole("link", { name, exact: true });
export const words = (page: Page, text: string, exact = true) =>
  main(page).getByText(text, { exact });
export const readPress = (page: Page) => page.locator("[data-part=read-page]:not(:disabled)");

/** The app, its page and how this run of it looks. */
export interface Way {
  readonly app: RunningApp;
  readonly page: Page;
  readonly say: Say;
  readonly language: Language;
  readonly picture: (name: string) => Promise<unknown>;
}

export const WINDOW = { width: 1280, height: 760 };
export const LOOK = { en: "light", ar: "dark" } as const;

/** Takes the pictures of one test file into its own folder, by the language and its look. */
export function picturesIn(folder: string) {
  const shots = join(import.meta.dirname, "../../dist/e2e", folder);
  rmSync(shots, { recursive: true, force: true });
  mkdirSync(shots, { recursive: true });
  return (page: Page, language: Language) => (name: string) =>
    attachmentShot(page, join(shots, `${language}-${LOOK[language]}-${name}.png`));
}
