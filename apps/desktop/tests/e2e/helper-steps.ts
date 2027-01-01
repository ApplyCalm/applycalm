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
  providerRootOf,
  type RunningApp,
  shown,
  startApp,
  STEP_MS,
} from "./app.ts";
import { importCvs } from "./fit-steps.ts";
import { JOB, send, siteCard } from "./job-steps.ts";
import type { Say } from "./messages.ts";

export { hearEachStep, hears, listen, picture, timesSaid } from "./announcer-steps.ts";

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

export const standing = (row: Locator, say: Say, key: string) =>
  row.getByText(beforeTime(say, key));

export const stands = (row: Locator, say: Say, key: string) =>
  shown(standing(row, say, key), { timeout: STEP_MS });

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
