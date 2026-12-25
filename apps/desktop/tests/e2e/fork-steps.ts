// What the end-to-end tests of forks share: the turns up to an application's tailored CV and a
// second CV for its fork, and the person's steps between the two.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { isolated } from "../../src/renderer/format.ts";
import { appearIn } from "./appear.ts";
import { setPageSize, shown, shownWhen, STEP_MS } from "./app.ts";
import { FIT_TURN, importTurn } from "./fit-steps.ts";
import { SUMMARY, TAILOR_TURN } from "./fill-steps.ts";
import { firstTurnCalls, JOB, shownId } from "./job-steps.ts";
import type { Say } from "./messages.ts";

// Made-up data only (AGENTS.md, rule 8).
export const OTHER_SUMMARY = "Map engineer who writes the guides gardeners keep.";
const OTHER_TAILOR_TURN = {
  calls: [
    {
      name: "ac_resume_propose_diff",
      arguments: {
        patches: [
          { kind: "replace_summary", text: OTHER_SUMMARY, cites: [1] },
          { kind: "reorder_skills", skills: ["WebGL", "TypeScript"], cites: [1] },
        ],
      },
    },
  ],
};
export { SUMMARY };

/** The turns up to the changes of the first application, then the fork's own, then `after`. */
export const turnsWith = (language: "en" | "ar", form: string, after: readonly object[]) => [
  importTurn(language),
  { calls: firstTurnCalls(form) },
  FIT_TURN,
  TAILOR_TURN,
  OTHER_TAILOR_TURN,
  ...after,
];

/** The name a fork of the test's job gets. */
export const FORK = `${JOB.role} (2)`;

const whole = (name: string) =>
  new RegExp(`^${name.replaceAll(/[\\^$.*+?()[\]{}|]/gu, "\\$&")}$`, "u");

/** The row whose whole name is `name`, as a copy's name begins with the first one's. */
export const sidebarRow = (page: Page, name: string) =>
  page
    .locator("[data-part=sidebar] nav")
    .getByRole("link", { name })
    .filter({ has: page.locator("[data-role]", { hasText: whole(name) }) });

/** Forks the application of the sidebar row `name` by its menu, and gives the fork's id. */
export async function forks(page: Page, say: Say, name: string): Promise<string> {
  await sidebarRow(page, name).click({ button: "right" });
  await page.getByRole("option", { name: say("fork.make"), exact: true }).click();
  await shown(page.locator("[data-part=forked]"), { timeout: STEP_MS });
  return shownId(page);
}

/** Takes the CV of the fork on show back to the first application, which the page then opens. */
export async function confirmsBringBack(page: Page, say: Say): Promise<void> {
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: say("fork.bringConfirm"), exact: true }).click();
  const brought = page.locator("[data-part=cv-brought]");
  await shown(brought.getByText(say("fork.brought", { name: isolated(FORK) })), {
    timeout: STEP_MS,
  });
}

// The window's own size, as a picture beside a page the tab shows is cut to the window.
export const WIDE = { width: 1280, height: 768 };
const SMALL = { width: 960, height: 640 };

/** Takes the page as it stands in both looks, and in the smallest window, with `inView` in view. */
export async function pictures(page: Page, path: string, inView?: string): Promise<void> {
  // One session sets the size and takes the picture, as another would draw the window's own size.
  const session = await page.context().newCDPSession(page);
  const take = async (name: string, size: typeof WIDE) => {
    const as = { ...size, deviceScaleFactor: 0, mobile: false };
    await session.send("Emulation.setDeviceMetricsOverride", as);
    // The page takes its new width a moment later.
    await shownWhen(page, ({ width }) => innerWidth === width, size, { timeout: STEP_MS });
    await shown(page.locator("[data-screen]"));
    if (inView !== undefined) await page.locator(inView).last().scrollIntoViewIfNeeded();
    const { data } = await session.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(`${path}-${name}.png`, Buffer.from(data, "base64"));
  };
  for (const appearance of ["dark", "light"] as const) {
    await appearIn(page, appearance);
    await take(`${appearance}-960`, SMALL);
    await take(appearance, WIDE);
  }
  await session.detach();
  await setPageSize(page, WIDE);
}

/** Where a test keeps the pictures of its steps, in apps/desktop/dist/e2e/forks for the owner. */
export const shots = join(import.meta.dirname, "../../dist/e2e/forks");

/** Waits until what has the focus is what `has` finds, as it moves once the page is drawn again. */
export async function untilFocused(page: Page, has: string): Promise<void> {
  const found = page.locator(`${has}:focus`);
  await shown(found, { timeout: STEP_MS });
  assert.equal(await found.count(), 1);
}

/** Confirms the form's site on the card of the copy on show. */
export async function confirmsItsSite(page: Page, say: Say): Promise<void> {
  const card = page.locator("article").filter({ hasText: say("site.question") });
  const yes = card.getByRole("button", { name: say("site.confirm") });
  await yes.click({ timeout: STEP_MS });
  await shown(yes, { state: "detached" });
}

/** Opens application `id` in the Workspace. */
export async function opens(page: Page, id: string): Promise<void> {
  await page.evaluate((application) => {
    location.hash = `#workspace/${application}`;
  }, id);
  await shown(page.locator("[data-part=feed]"), { timeout: STEP_MS });
}

/** The card of the changes to the CV, the innermost section with its heading. */
export const cvCard = (page: Page, say: Say) =>
  page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: say("cv.title") }) })
    .last();

/** The strip over the message box that says what holds a fork. */
export const notice = (page: Page) => page.locator("[data-part=fork-notice]");
