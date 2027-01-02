// What an error nothing catches in the main process does (ARCHITECTURE §9): the app writes it to
// a log file, says so above every pane and goes on. One as the app starts quits it, in a test run
// with no box. The test build fails on cue (test-run.ts).
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { ENCRYPTED_MARK } from "../../src/main/kept-sign-ins.ts";
import {
  exitCodeOf,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
  shownWhen,
} from "./app.ts";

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
  await shown(page.locator(`[data-screen^="${route}"]`), { timeout: STEP_MS });
}

async function noticeText(page: Page, says: string): Promise<string> {
  await shown(notice(page).filter({ hasText: says }), { timeout: STEP_MS });
  return (await notice(page).textContent()) ?? "";
}

void test("an error nothing catches is logged and shown, and the app goes on", LIMIT, async () => {
  const userData = freshFolder("errors");
  const log = logOf(userData);
  const app = await startApp(userData, ENGLISH, { APPLYCALM_FAIL: "moves" });
  try {
    const { page } = app;
    assert.equal(await notice(page).count(), 0);
    await openAt(page, "settings/general");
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
    await shownWhen(page, () => matchMedia("(prefers-color-scheme: dark)").matches);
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
    await shown(notice(page), { state: "detached", timeout: STEP_MS });
    await openAt(page, "answers");
    const anew = await noticeText(page, log);
    assert.ok(!anew.includes("in all"), anew);
    assert.equal(timesIn(log).length, 3);
    assert.equal(await notice(page).getByRole("button", { name: "Show log file" }).count(), 1);
  } finally {
    await app.close();
  }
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
  },
);

void test(
  "a workspace folder that cannot be made stops the start, and the log names the folder and the system's error",
  LIMIT,
  async () => {
    const userData = freshFolder("errors-not-private");
    // A file where the workspace's folder belongs, so no folder can be made there.
    const workspace = join(userData, "workspace");
    writeFileSync(workspace, "");
    assert.equal(await exitCodeOf(userData), 1);
    const logged = readFileSync(logOf(userData), "utf8");
    assert.ok(logged.includes(`The folder could not be made: ${workspace}`), logged);
    // The system's own error stays in the log, under the app's.
    assert.match(logged, /\[cause\]: Error: EEXIST/);
  },
);

void test(
  "an unsigned build stops on the folder a signed one used, and leaves its sign-ins as they are",
  LIMIT,
  async () => {
    const userData = freshFolder("errors-unsigned");
    // The tests' build is unsigned, as a developer release is. A signed one left these two files.
    writeFileSync(join(userData, ENCRYPTED_MARK), "");
    const profile = join(userData, "Partitions", "applycalm-profile-1");
    mkdirSync(profile, { recursive: true });
    const cookies = join(profile, "Cookies");
    writeFileSync(cookies, "made-up encrypted sign-ins");
    assert.equal(await exitCodeOf(userData), 1);
    assert.match(readFileSync(logOf(userData), "utf8"), /Another build encrypted the sign-ins/);
    assert.equal(readFileSync(cookies, "utf8"), "made-up encrypted sign-ins");
    assert.deepEqual(readdirSync(profile), ["Cookies"]);
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
