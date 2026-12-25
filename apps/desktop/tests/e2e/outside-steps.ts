// What the end-to-end tests of the agents outside ApplyCalm share: the looks and their pictures in
// dist/e2e/outside-agents, and Settings' Outside agents. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "playwright-core";
import type { Language } from "../../src/shared/settings.ts";
import { setPageSize, shown, shownWhen } from "./app.ts";
import { takeLog } from "./crash-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import type { Say } from "./messages.ts";

const SHOTS = join(import.meta.dirname, "../../dist/e2e/outside-agents");
mkdirSync(SHOTS, { recursive: true });
const WIDE = { width: 1280, height: 800 };
export const NARROW = { width: 960, height: 640 };

export interface Look {
  readonly language: Language;
  readonly appearance: "light" | "dark";
}
export const LOOKS = [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
  { language: "en", appearance: "dark" },
  { language: "ar", appearance: "light" },
] as const satisfies readonly Look[];
/** One look in each language, which between them show both appearances. */
export const BOTH = [LOOKS[0], LOOKS[1]] as const;

export type Shot = (name: string, at?: Locator) => Promise<void>;

/** Takes a picture with `at` in view in a small window and in a usual one, which the page keeps. */
export const shotsOf =
  (page: Page, { language, appearance }: Look): Shot =>
  async (name, at) => {
    for (const [size, end] of [
      [NARROW, "-narrow"],
      [WIDE, ""],
    ] as const) {
      await setPageSize(page, size);
      await shownWhen(page, ({ width }) => innerWidth === width, size);
      await at?.scrollIntoViewIfNeeded();
      await attachmentShot(page, join(SHOTS, `${name}-${language}-${appearance}${end}.png`));
    }
  };

export const goTo = (page: Page, hash: string) =>
  page.evaluate((address) => {
    location.hash = address;
  }, hash);

export const choice = (page: Page, say: Say, which: "on" | "off") =>
  page
    .getByRole("radiogroup", { name: say("settings.outside.access") })
    .getByRole("radio", { name: say(`settings.outside.${which}`), exact: true });

export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Takes away the log of what the test broke on purpose, which names `what` alone and no key. */
export function brokeOnPurpose(userData: string, what: RegExp, key: string): void {
  const text = takeLog(userData, "outside");
  const errors = text.split("\n").filter((line) => line.startsWith("Error: "));
  assert.ok(errors.length > 0, "the failure is logged");
  for (const line of errors) assert.match(line, what);
  assert.ok(!text.includes(key), "the log holds the key");
}

/** Puts away the bar of a logged failure, as its path to the log is no made-up one for a picture. */
export async function dismissError(page: Page, say: Say): Promise<void> {
  const dismiss = button(page, say("errors.dismiss"));
  await shown(dismiss);
  await dismiss.click();
  await shown(dismiss, { state: "detached" });
}

/** Copies the text as the person does, and reads from it what an agent would. */
export async function connected(page: Page, say: Say, folder: string) {
  const copied = join(folder, "copied");
  rmSync(copied, { force: true });
  await button(page, say("settings.outside.copyText")).click();
  await shown(button(page, say("pack.copied")));
  const text = readFileSync(copied, "utf8");
  const [, address] = /^url = "(\S+)"$/m.exec(text) ?? [];
  const [, key] = /Authorization = "Bearer (\S+)"/.exec(text) ?? [];
  assert.ok(address !== undefined && key !== undefined, text);
  return { address, key, text };
}
