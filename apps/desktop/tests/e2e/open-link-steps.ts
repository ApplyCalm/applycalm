// What the end-to-end tests of the "Open in ApplyCalm" link share. Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { LINK_SCHEME } from "../../src/shared/job-link.ts";
import { exitCodeOf, fakeTasksFile, shown } from "./app.ts";
import type { Say } from "./messages.ts";

export const JOB = "https://orchard-lane.example/careers/support-engineer?ref=board";
export const OTHER = "https://kestrel-maps.example/jobs/courier-app-developer";

/** The link the bookmark opens on the page `address`. */
export const linkTo = (address: string): string =>
  `${LINK_SCHEME}://new?address=${encodeURIComponent(address)}`;

/** Opens `links` as Windows and Linux do: a second start that hands them over and quits. */
export async function openLinks(userData: string, ...links: readonly string[]): Promise<void> {
  assert.equal(await exitCodeOf(userData, {}, ...links), 0);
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
