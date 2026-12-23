// What the end-to-end tests of helpers share: a helper's row in the feed, and what a screen reader
// hears of it.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import type { Settings } from "../../src/shared/settings.ts";
import {
  fakeHarnessFile,
  freshFolder,
  openSettings,
  providerRootOf,
  type RunningApp,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
} from "./app.ts";
import { attachmentShot, importCvs } from "./fit-steps.ts";
import { JOB, send, siteCard } from "./job-steps.ts";
import type { Say } from "./messages.ts";

/** What stands before the app starts: the workspace's own data, and what the app's process is told. */
interface Before {
  readonly seed?: (userData: string) => Promise<void>;
  readonly cues?: Parameters<typeof startApp>[2];
}

/** The app on a computer with two providers' tools, whose scripted harness runs `turns` in order. */
export async function connected(
  name: string,
  settings: Settings,
  turns: readonly object[],
  { seed, cues }: Before = {},
): Promise<RunningApp & { readonly userData: string }> {
  const userData = freshFolder(name);
  const bin = join(providerRootOf(userData), "bin");
  mkdirSync(bin, { recursive: true });
  plantCli(bin, "claude");
  plantCli(bin, "grok");
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
  await seed?.(userData);
  return { ...(await startApp(userData, settings, cues)), userData };
}

export const rowOf = (page: Page, task: string) =>
  page.locator("[data-part=helper]").filter({ hasText: task });

/** `key`'s words before the length of time in them, which a clock decides. */
const beforeTime = (say: Say, key: string) => say(key, { duration: "|" }).split("|")[0] ?? "";

export const stands = (row: Locator, say: Say, key: string) =>
  shown(row.getByText(beforeTime(say, key)), { timeout: STEP_MS });

/** Keeps every text the live region is given, on the page's root, one to a line. */
export const listen = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    let last = "";
    new MutationObserver(() => {
      const said = document.querySelector("[data-part=announcer]")?.textContent ?? "";
      if (said !== last && said !== "")
        root.setAttribute("data-said", `${root.getAttribute("data-said") ?? ""}${said.trim()}\n`);
      last = said;
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });

export const hears = (page: Page, words: string) =>
  shownWhen(
    page,
    ({ text }) =>
      document.documentElement.getAttribute("data-said")?.includes(String(text)) === true,
    { text: words },
    { timeout: STEP_MS },
  );

export const timesSaid = async (page: Page, words: string) =>
  ((await page.locator("html").getAttribute("data-said")) ?? "").split(words).length - 1;

export async function hearEachStep(page: Page, say: Say) {
  await openSettings(page, "general");
  const group = page.getByRole("radiogroup", { name: say("settings.announcements.label") });
  await group.getByRole("radio", { name: say("settings.announcements.everything") }).click();
  await shown(
    group.locator("[aria-checked=true]").getByText(say("settings.announcements.everything")),
  );
  await page.goto("applycalm://app/index.html#workspace/new");
}

/** Keeps `part` in both appearances, as `file` with `-light` or `-dark` after it. */
export async function picture(page: Page, part: Locator, file: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await shown(part);
    await attachmentShot(page, `${file}-${colorScheme}.png`);
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/** Skips the application at its fit card, and opens who its record says worked on it. */
export async function skipToRecord(page: Page, say: Say): Promise<Locator> {
  const card = page.locator("article").filter({ hasText: say("fit.title") });
  await card.getByRole("button", { name: say("fit.skip") }).click();
  await shown(card.getByText(say("fit.skipped"), { exact: true }), { timeout: STEP_MS });
  await page.goto("applycalm://app/index.html#applications");
  await page.locator("main").getByRole("link", { name: JOB.role }).click();
  const workers = page.locator("[data-part=workers]");
  await workers.scrollIntoViewIfNeeded();
  await shown(page.getByRole("heading", { name: say("record.workers"), exact: true }));
  return workers;
}

/** Sends the job `link` and confirms the site of its `form`, after which the fit turn starts. */
export async function toFitTurn(page: Page, say: Say, link: string, form: string) {
  await importCvs(page);
  await send(page, say, link);
  const site = await siteCard(page, say, form);
  await site.getByRole("button", { name: say("site.confirm") }).click();
}
