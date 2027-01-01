// What the tests of the plus after the browser's tabs share (Next 890).
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { fakeHarnessFile, freshFolder, type RunningApp, shown, startApp, STEP_MS } from "./app.ts";
import { browserBar, read, tabPage, type } from "./fill-steps.ts";
import { LOOKS, toForm } from "./gone-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const shots = join(import.meta.dirname, "../../dist/e2e/new-tab");
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
export const NAME = "First name";
/** A turn that fills in the form's first field and stays at work. */
export const WORKS = { calls: [toForm, read, type(`${NAME} *`, "Rana")], waits: true };

export const strip = (page: Page, say: Say) =>
  page.getByRole("list", { name: say("browser.tabs") }).getByRole("listitem");
export const plus = (page: Page, say: Say) =>
  browserBar(page)
    .getByRole("button", { name: say("browser.newTab"), exact: true })
    .last();
export const address = (page: Page, say: Say) =>
  page.getByRole("textbox", { name: say("browser.address") });
/** What the agent's `form` has in its first field. */
export const nameOn = (app: RunningApp, form: string) =>
  tabPage(app, form).getByLabel(NAME).first().inputValue();

/** Waits until the strip has `count` tabs with the one at `on` on show. */
export const untilTabs = (page: Page, count: number, on: number) =>
  until(`${count} tabs, the one at ${on} on show`, async () => {
    const state = await page.evaluate(() => window.applycalm.getTabState());
    return state?.tabs.length === count && state.shown === on ? true : undefined;
  });

/** The tab on show is an empty one, with the keys in its address. */
export async function atNewTab(page: Page, say: Say) {
  await shown(browserBar(page).getByText(say("browser.noPage"), { exact: true }), {
    timeout: STEP_MS,
  });
  const field = address(page, say);
  assert.equal(await field.inputValue(), "");
  await until("the keys in the address", async () =>
    (await field.evaluate((one) => one === document.activeElement)) ? true : undefined,
  );
}

/** The person opens a tab with the plus, which makes `count` with the new one at `on`. */
export async function opensOwn(page: Page, say: Say, count: number, on: number) {
  await plus(page, say).click();
  await untilTabs(page, count, on);
  await atNewTab(page, say);
}

/** The person types `to` in the address of the tab on show, which then opens it. */
export async function types(page: Page, say: Say, to: string, title: string) {
  await address(page, say).fill(to);
  await address(page, say).press("Enter");
  await shown(strip(page, say).getByText(title).last(), { timeout: STEP_MS });
}

/** An app in `look` on a made-up AI that does `turns`, with what its tests share. */
export async function appWith(
  name: string,
  [language, appearance]: (typeof LOOKS)[number],
  turns: object[],
  start: { readonly main?: string; readonly APPLYCALM_UNDO_MS?: string } = {},
) {
  const userData = freshFolder(`${name}-${language}`);
  writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
  const app = await startApp(userData, { language, appearance }, start);
  const picture = (shot: string) =>
    app.page.screenshot({ path: join(shots, `${language}-${appearance}-${shot}.png`) });
  return { app, userData, page: app.page, say: messagesOf(language), picture };
}
export type Looking = Awaited<ReturnType<typeof appWith>>;
