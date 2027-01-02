// What the end-to-end tests of the "Open in ApplyCalm" link share. Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { LINK_SCHEME } from "../../src/shared/job-link.ts";
import { exitCodeOf, fakeTasksFile, shown } from "./app.ts";
import type { Say } from "./messages.ts";
import { until } from "./until.ts";

export const JOB = "https://orchard-lane.example/careers/support-engineer?ref=board";
export const OTHER = "https://kestrel-maps.example/jobs/courier-app-developer";

/** The app's main process with the ways in that open-url-main.ts adds. */
export const MAIN = join(import.meta.dirname, "open-url-main.ts");

/** The link the bookmark opens on the page `address`. */
export const linkTo = (address: string): string =>
  `${LINK_SCHEME}://new?address=${encodeURIComponent(address)}`;

/** Opens `links` as Windows and Linux do: a second start that hands them over and quits. */
export async function openLinks(userData: string, ...links: readonly string[]): Promise<void> {
  assert.equal(await exitCodeOf(userData, {}, ...links), 0);
}

/** Says `line` to MAIN, which hears the page's console. */
const tell = (page: Page, line: string): Promise<void> =>
  page.evaluate((words) => {
    console.log(words);
  }, line);

/** Hands the app that MAIN runs a link, as macOS does. */
export const openUrl = (page: Page, link: string) => tell(page, `open-url ${link}`);

/** Makes the next call for the bookmark's copy fail. */
export const breakCopy = (page: Page) => tell(page, "no-copy");

/** Presses the mouse in the tab at `address`, as the person does. */
export const clickTab = (page: Page, address: string) => tell(page, `click-in ${address}`);

/** Presses the app's shortcut for Settings in the tab at `address`. */
export const askSettingsInTab = (page: Page, address: string) =>
  tell(page, `settings-in ${address}`);

/** Puts a finger on the page of a tab, or on the app's own. */
export async function touch(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 2, y: 2 }],
  });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
}

/** Presses Enter as `pressEnter` does, in the tab at `address`. */
export const enterInTab = (page: Page, userData: string, address: string) =>
  entered(page, userData, `enter-in ${address}`);

/**
 * Presses Enter as a keyboard does, right behind `link` when there is one, and gives whether the
 * app stopped it before the page.
 */
export const pressEnter = (page: Page, userData: string, link?: string) =>
  entered(page, userData, link === undefined ? "press-enter" : `open-url-enter ${link}`);

async function entered(page: Page, userData: string, line: string): Promise<string> {
  const file = join(userData, "enter");
  rmSync(file, { force: true });
  await tell(page, line);
  return until("answer to the Enter", () =>
    existsSync(file) ? readFileSync(file, "utf8") || undefined : undefined,
  );
}

/** Whether nothing on the page has the focus, so an Enter presses nothing. */
export const nothingFocused = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.activeElement === document.body);

/** The addresses of the pages the keyboard went to, in turn. */
function keysWent(userData: string): readonly string[] {
  const file = join(userData, "keys-at");
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
}

/** The address of the page the keyboard went to last. */
export const keysNow = (userData: string): string | undefined => keysWent(userData).at(-1);

/** Waits until the last page the keyboard went to is one whose address starts with `address`. */
export const keysAt = (userData: string, address: string): Promise<true> =>
  until("the keyboard's page", () => keysNow(userData)?.startsWith(address) || undefined);

/**
 * Has the tab at `address` take the keyboard. On Linux it takes it from every program of the screen
 * (open-url-main.ts), so nothing is asked on a desktop that someone may use.
 */
function takeKeys(page: Page, address: string): Promise<void> {
  const desktop = process.platform === "linux" ? process.env["XDG_CURRENT_DESKTOP"] : undefined;
  if (desktop)
    throw new Error(
      `This test takes the keyboard, and ${desktop} may be in use. Start it on a screen of its own: env -u XDG_CURRENT_DESKTOP xvfb-run`,
    );
  return tell(page, `keys-to ${address}`);
}

/** Gives the tab at `address` the keyboard, as a click in it does. */
export async function tabTakesKeys(page: Page, userData: string, address: string): Promise<void> {
  await takeKeys(page, address);
  await keysAt(userData, address);
}

/** Gives the tab at `address` the keyboard, and waits until the app's own page has it again. */
export async function tabGivesKeysBack(page: Page, userData: string, address: string) {
  const before = keysWent(userData).length;
  await takeKeys(page, address);
  await until("the keyboard back in the app", () => {
    const [tab, back] = keysWent(userData).slice(before);
    return (tab === address && back?.startsWith("applycalm://")) || undefined;
  });
}

export const noticeOf = (page: Page) => page.locator("[data-part=job-link]");

export const press = (page: Page, say: Say, key: string) =>
  noticeOf(page)
    .getByRole("button", { name: say(key), exact: true })
    .click();

export const noticeGone = (page: Page) => shown(noticeOf(page), { state: "detached" });

/** The address the window shows, after its #. */
export const routeOf = (page: Page): Promise<string> => page.evaluate(() => location.hash.slice(1));

/** Fails when a link did more than put an address in the box. */
export async function nothingStarted(page: Page, userData: string): Promise<void> {
  assert.deepEqual(await page.evaluate(() => window.applycalm.listApplications()), []);
  assert.equal(existsSync(fakeTasksFile(userData)), false, "an agent was given a task");
  assert.equal(existsSync(join(userData, "opened-links")), false, "a page opened outside the app");
  const tab = await page.evaluate(() => window.applycalm.getTabState());
  assert.equal(tab, undefined, "the browser opened a site");
}

/** The settings as the app keeps them on disk. */
export const settingsOf = (userData: string): string =>
  readFileSync(join(userData, "settings.json"), "utf8");
