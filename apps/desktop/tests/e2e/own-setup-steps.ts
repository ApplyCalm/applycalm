// What the tests of a provider's own fields and variables in Settings share, in English.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { shown } from "./app.ts";
import { type Computer, type HeldTool, until } from "./held-tools.ts";
import { messagesOf } from "./messages.ts";
import { detailOf, headingOf } from "./provider-steps.ts";

export const say = messagesOf("en");
export const look = { language: "en", appearance: "light" } as const;
export const KEY = "made-up-key-value";

export async function pageOf(page: Page, id: HeldTool | "codex") {
  await page.evaluate((shownId) => {
    location.hash = `settings/${shownId}`;
  }, id);
  await shown(headingOf(page, say, id));
  return detailOf(page);
}

export const field = (page: Page, label: string) =>
  detailOf(page).getByRole("textbox", { name: label, exact: true });
export const variable = (page: Page, number: number) =>
  detailOf(page)
    .locator("[data-part=variable]")
    .nth(number - 1);
export const valueOf = (page: Page, number: number) =>
  variable(page, number).locator("input").nth(1);
export const nameOf = (page: Page, number: number) =>
  field(page, say("settings.providers.own.variableName", { number: String(number) }));
export const press = (page: Page, name: string) =>
  detailOf(page).getByRole("button", { name, exact: true });

export const readSettings = ({ folder }: Computer): string =>
  readFileSync(join(folder, "settings.json"), "utf8");
export const saved = (made: Computer, words: string) =>
  until(`${words} saved`, () => readSettings(made).includes(words));

export async function addVariable(page: Page, number: number, name: string, value: string) {
  await press(page, say("settings.providers.own.addVariable")).click();
  await nameOf(page, number).fill(name);
  await valueOf(page, number).fill(value);
  await valueOf(page, number).press("Enter");
}

/** The empty value field of a variable whose locked value is saved. */
export const savedValue = (page: Page, number: number) =>
  variable(page, number).getByPlaceholder(say("settings.providers.own.valueKept"), { exact: true });

/** Moves the focus out of the variables' rows, after which the page holds no saved locked value. */
export const leaveRow = (page: Page) =>
  press(page, say("settings.providers.own.addVariable")).focus();
