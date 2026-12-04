// What an error nothing catches in the main process does (ARCHITECTURE §9): the app writes it to
// a log file, says so above every pane and goes on. One as the app starts quits it, in a test run
// with no box. The test build fails on cue (test-run.ts).
import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { exitCodeOf, freshFolder, LIMIT, startApp, STEP_MS, watchFront } from "./app.ts";

const neverInFront = watchFront();
const ENGLISH = { language: "en", appearance: "light" } as const;
const notice = (page: Page) => page.locator('[data-part="error-notice"]');
const logOf = (userData: string) => join(userData, "logs", "errors.log");

/** The times the log file gives its errors, in the order they came. */
const timesIn = (log: string): string[] =>
  [...readFileSync(log, "utf8").matchAll(/^(\S+Z) \w+$/gm)].map((line) => String(line[1]));

/** A time of the log as the page writes it, in the page's own Intl. */
const clockOf = (page: Page, time: string): Promise<string> =>
  page.evaluate(
    (iso) =>
      new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(new Date(iso)),
    time,
  );

async function openAt(page: Page, route: string): Promise<void> {
  await page.goto(`applycalm://app/index.html#${route}`);
  await page.locator(`[data-screen^="${route}"]`).waitFor({ timeout: STEP_MS });
}

async function noticeText(page: Page, says: string): Promise<string> {
  await notice(page).filter({ hasText: says }).waitFor({ timeout: STEP_MS });
  return (await notice(page).textContent()) ?? "";
}

void test("an error nothing catches is logged and shown, and the app goes on", LIMIT, async () => {
  const userData = freshFolder("errors");
  const log = logOf(userData);
  const app = await startApp(userData, ENGLISH, { APPLYCALM_FAIL: "moves" });
  try {
    const { page } = app;
    assert.equal(await notice(page).count(), 0);
    await openAt(page, "settings");
    const once = await noticeText(page, log);
    assert.ok(once.startsWith("ApplyCalm ran into an error and kept running"), once);
    const [first] = timesIn(log);
    assert.ok(first !== undefined);
    assert.ok(once.includes(`At ${await clockOf(page, first)}.`), once);
    assert.match(
      readFileSync(log, "utf8"),
      /uncaughtException\nError: A made-up error on move 1\n {4}at /,
    );
    // The main process still answers the page: a setting saves.
    await page.getByRole("radiogroup", { name: "Appearance" }).getByText("Dark").click();
    await page.waitForFunction(() => matchMedia("(prefers-color-scheme: dark)").matches);
    assert.match(readFileSync(join(userData, "settings.json"), "utf8"), /"dark"/);

    await openAt(page, "applications");
    const again = await noticeText(page, "2 in all");
    const [, last] = timesIn(log);
    assert.ok(last !== undefined);
    const between = `The first at ${await clockOf(page, first)} and the last at ${await clockOf(page, last)}, 2 in all.`;
    assert.ok(again.includes(between), again);
    assert.match(
      readFileSync(log, "utf8"),
      /unhandledRejection\nError: A made-up rejection on move 2\n/,
    );

    await notice(page).getByRole("button", { name: "Dismiss" }).click();
    await notice(page).waitFor({ state: "detached", timeout: STEP_MS });
    await openAt(page, "answers");
    const anew = await noticeText(page, log);
    assert.ok(!anew.includes("in all"), anew);
    assert.equal(timesIn(log).length, 3);
    assert.equal(await notice(page).getByRole("button", { name: "Show log file" }).count(), 1);
  } finally {
    await app.close();
  }
  rmSync(log);
});

void test("an error the log cannot take says its details are lost", LIMIT, async () => {
  const userData = freshFolder("errors-lost");
  // A file where the logs folder should be, so the log cannot be written.
  writeFileSync(join(userData, "logs"), "");
  const app = await startApp(userData, ENGLISH, { APPLYCALM_FAIL: "moves" });
  try {
    const { page } = app;
    await openAt(page, "settings");
    const lost = await noticeText(page, "so its details are lost");
    assert.ok(lost.includes(logOf(userData)), lost);
    assert.equal(await notice(page).getByRole("button", { name: "Show log file" }).count(), 0);
    assert.equal(await notice(page).getByRole("button", { name: "Dismiss" }).count(), 1);
  } finally {
    await app.close();
  }
});

void test(
  "an error as the app starts is logged, and a test run quits with no box",
  LIMIT,
  async () => {
    const userData = freshFolder("errors-start");
    assert.equal(await exitCodeOf(userData, { APPLYCALM_FAIL: "start" }), 1);
    const log = logOf(userData);
    assert.match(
      readFileSync(log, "utf8"),
      /^\S+Z start\nError: A made-up failure as the app starts\n/,
    );
    rmSync(log);
    neverInFront();
  },
);
