// What the tests of the browser's profiles share: adding one in Settings, and the pick in the pane.
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { openSettings, type RunningApp, shown, STEP_MS } from "./app.ts";
import { browserBar, tabPage, tabsAt } from "./fill-steps.ts";
import type { Say } from "./messages.ts";

/** Opens `address` from the pane's address field. */
export async function opens(page: Page, say: Say, address: string): Promise<void> {
  const field = page.getByRole("textbox", { name: say("browser.address") });
  await field.fill(address);
  await field.press("Enter");
}

/** The page of the one tab at `address`, which the DevTools connection can see after the app does. */
export async function siteTab(app: RunningApp, address: string): Promise<Page> {
  const deadline = Date.now() + STEP_MS;
  while (tabsAt(app.page, address) !== 1) {
    if (Date.now() > deadline)
      throw new Error(`${tabsAt(app.page, address)} tabs show ${address}, and not one`);
    await app.page.evaluate(() => new Promise(requestAnimationFrame));
  }
  const page = tabPage(app, address);
  await page.waitForLoadState();
  return page;
}

export const newWorkspace = (page: Page) => page.goto("applycalm://app/index.html#workspace/new");

/** The pane's More menu, open, with its group of profiles. */
export async function profileGroup(page: Page, say: Say) {
  await page.getByRole("combobox", { name: say("browser.more"), exact: true }).click();
  const group = page.getByRole("group", { name: say("browser.profile"), exact: true });
  await shown(group);
  return group;
}

/** The person's pick of the profile called `name` in the pane's More menu. */
export async function picks(page: Page, say: Say, name: string): Promise<void> {
  const group = await profileGroup(page, say);
  await group.getByRole("option", { name, exact: true }).click();
}

/** The name of the profile the pane's pages are in. */
export const mark = (page: Page, name: string) =>
  browserBar(page).locator("[data-part=browser-profile]").getByText(name, { exact: true });

/** The row of the profile called `name` in Settings. */
export const rowOf = (page: Page, name: string) =>
  page.locator("[data-part=browser-profile]").filter({
    has: page.getByRole("heading", { name, exact: true }),
  });

/** Opens Add profile in Settings, and gives its dialog. */
export async function addDialog(page: Page, say: Say) {
  await openSettings(page, "browser");
  await page.getByRole("button", { name: say("settings.profiles.add"), exact: true }).click();
  const dialog = page.getByRole("dialog", { name: say("settings.profiles.addTitle") });
  return { dialog, field: dialog.getByRole("textbox", { name: say("settings.profiles.name") }) };
}

/** Adds a profile called `name` in Settings. */
export async function addsProfile(page: Page, say: Say, name: string): Promise<void> {
  const { field } = await addDialog(page, say);
  await field.fill(name);
  await field.press("Enter");
  await shown(rowOf(page, name));
}

export const profileOf = (page: Page, application: string | null) =>
  page.evaluate((asked) => window.applycalm.getProfileOf(asked), application);

const ASKS = ["profileReloads", "profileAnswer", "profileBefore", "profileTabs", "profileOthers"];

/** Presses Change profile in the question, which says these things of the tabs and no other. */
export async function changes(
  page: Page,
  say: Say,
  asked: readonly string[] = ["profileReloads"],
): Promise<void> {
  const asks = page.getByRole("alertdialog");
  await shown(asks);
  const count = (key: string) => asks.getByText(say(`browser.${key}`), { exact: true }).count();
  const said = await Promise.all(ASKS.map(count));
  assert.deepEqual(
    said,
    ASKS.map((key) => (asked.includes(key) ? 1 : 0)),
  );
  await asks.getByRole("button", { name: say("browser.profileYes"), exact: true }).click();
}

/** Asks the page `read` until it gives `wanted`. A `waitForFunction` takes a promise for a yes. */
async function untilRead(page: Page, read: () => Promise<string>, wanted: string): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  for (let now = await read(); now !== wanted; now = await read()) {
    if (Date.now() > deadline) throw new Error(`It is ${now}, and never ${wanted}`);
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
}

/** Waits until the pane has these tabs alone. A first one that waits for a page has no address. */
export function untilTabs(page: Page, addresses: readonly string[]): Promise<void> {
  const read = () =>
    page.evaluate(async () => {
      const state = await window.applycalm.getTabState();
      return JSON.stringify(state?.tabs.map(({ address }) => address) ?? []);
    });
  return untilRead(page, read, JSON.stringify(addresses));
}

/** Waits until a form on its way keeps the pages of the next new application in their profile. */
export const untilSending = (page: Page): Promise<void> =>
  untilRead(
    page,
    () => page.evaluate(async () => JSON.stringify(await window.applycalm.getProfileChange(null))),
    '"sending"',
  );
