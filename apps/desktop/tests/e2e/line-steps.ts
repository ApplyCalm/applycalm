// Steps the tests of the waiting line share: its rows, its reasons and the applications in it.
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { shown, STEP_MS } from "./app.ts";
import { browserBar } from "./fill-steps.ts";
import { send, shownId } from "./job-steps.ts";
import type { Say } from "./messages.ts";
import { until } from "./until.ts";

/** A computer whose memory keeps five pages beside the ones at work, the fewest (kept-limit.ts). */
export const FEW_PAGES = { APPLYCALM_MEMORY: String(2_000 * 1024 * 1024) };

export const lineOf = (page: Page) => page.locator("[data-part=waiting-line]");
export const notice = (page: Page) => page.locator("[data-part=waits-in-line]");
/** Text as a person reads it, without the marks that keep a name's own direction. */
export const plain = (text: string) => text.replaceAll(/\p{Cf}/gu, "");

/** The sidebar's list of the applications the person works on. */
export const workingOn = (page: Page, say: Say) =>
  page.getByRole("navigation", { name: say("frame.workingOn") });

export const openJob = (page: Page, say: Say, id: string) =>
  workingOn(page, say).locator(`a[href$="workspace/${id}"]`).click();

/** Opens the page of a new application. */
export async function startNew(page: Page, say: Say) {
  await workingOn(page, say)
    .getByRole("button", { name: say("start.newApplication"), exact: true })
    .click();
  await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
}

/** Sends `link` as a new application and gives its id. */
export async function sendNew(page: Page, say: Say, link: string): Promise<string> {
  await startNew(page, say);
  await send(page, say, link);
  return until("new application", () => shownId(page) || undefined);
}

/** Opens the application `id` from its one row in the sidebar, of Working on or of the line. */
export const openFrom = (page: Page, say: Say, id: string) =>
  workingOn(page, say).or(lineOf(page)).locator(`a[href$="workspace/${id}"]`).click();

/** The pane of an application that waits: no page, no driving mark and no Take control. */
export async function emptyPane(page: Page, say: Say) {
  const bar = browserBar(page);
  await shown(bar.getByText(say("browser.opensOnTurn")), { timeout: STEP_MS });
  await shown(bar.getByText(say("browser.noPage")));
  assert.equal(await bar.getByRole("status").count(), 0);
  assert.equal(await bar.getByRole("button", { name: say("browser.takeControl") }).count(), 0);
}

/** Waits until the line's rows are `roles`, in their order. */
export const untilLine = (page: Page, roles: readonly string[]) =>
  until(`line of ${roles.join(", ")}`, async () => {
    const rows = await lineOf(page).locator("li a [data-role]").allInnerTexts();
    return rows.join("\n") === roles.join("\n") ? true : undefined;
  });

export const reasons = async (page: Page) =>
  (await lineOf(page).locator("li a [data-reason]").allInnerTexts()).map(plain);
