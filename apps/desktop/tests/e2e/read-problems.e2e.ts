// Late and failed reads in the desktop app. The test main process can delay a reply or refuse it.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { FIND_CHANNELS } from "../../src/shared/find-jobs.ts";
import { COMPUTER_CHANNELS } from "../../src/shared/other-computer.ts";
import { PROFILE_CHANNELS } from "../../src/shared/profile-calls.ts";
import { freshFolder, LIMIT, shown, startApp, watchFront } from "./app.ts";
import { givesAnswer, holdsAnswer } from "./hold-steps.ts";
import { messagesOf } from "./messages.ts";
import { addsProfile, rowOf } from "./profile-steps.ts";
import { until } from "./until.ts";
import { ANSWERS } from "./wake-words.ts";

// Made-up data only (AGENTS.md, rule 8).
const MAPS = {
  application: "7",
  company: "Kestrel Maps",
  role: "Map designer",
  status: "inProgress",
  changedAt: "2026-12-30T10:00:00.000Z",
};

const neverInFront = watchFront();
const marks = freshFolder("answers");
let given = 0;

/** Has the main process give `answer` to each call on `channel` from now on. */
async function answers(page: Page, channel: string, answer: unknown) {
  given += 1;
  const from = join(marks, String(given));
  const said = JSON.stringify({ channel, answer, from });
  await page.evaluate((words) => console.info(words), ANSWERS + said);
  await until("the main process to answer so", () => existsSync(from) || undefined);
}

const say = messagesOf("en");
const start = (folder: string) =>
  startApp(
    folder,
    { language: "en", appearance: "light" },
    { main: join(import.meta.dirname, "limit-main.ts") },
  );

void test(
  "a familiar site that fails in the existing tab asks for another press",
  LIMIT,
  async () => {
    const app = await start(freshFolder("familiar-site"));
    const { page } = app;
    try {
      await answers(page, FIND_CHANNELS.sites, ["jobs.example.com"]);
      await answers(page, CHANNELS.openPage, false);
      await page.goto("applycalm://app/index.html#find/new");
      await page.getByRole("button", { name: "jobs.example.com", exact: true }).click();
      const alert = page.locator("main").getByRole("alert");
      await shown(alert);
      assert.equal(await alert.textContent(), say("findJobs.state.openFailed"));
    } finally {
      await app.close();
    }
  },
);

void test("a late failure leaves the newer reason a profile is in use", LIMIT, async () => {
  const data = freshFolder("profile-read");
  const app = await start(data);
  const { page } = app;
  try {
    const name = "Maps";
    await addsProfile(page, say, name);
    const row = rowOf(page, name);
    const remove = row.getByRole("button", {
      name: say("settings.profiles.remove"),
      exact: true,
    });
    const asked = await holdsAnswer(page, data, PROFILE_CHANNELS.use, {});
    await remove.click();
    await asked();
    await answers(page, PROFILE_CHANNELS.use, {
      atWork: [{ application: "1", name: "Design" }],
      sites: [],
      keeps: [],
    });
    await remove.click();
    const reason = row.getByText(say("settings.profiles.inUse"));
    await shown(reason);
    const failed = page.waitForEvent("console", (message) => message.type() === "error");
    await givesAnswer(page, PROFILE_CHANNELS.use);
    await failed;
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await reason.count(), 1);
    assert.equal(await row.getByText(say("settings.profiles.failed")).count(), 0);
  } finally {
    await app.close();
  }
});

void test(
  "a failed refresh after an empty application list offers another read",
  LIMIT,
  async () => {
    const app = await start(freshFolder("empty-refresh"));
    const { page } = app;
    try {
      await answers(page, COMPUTER_CHANNELS.get, {
        state: "paired",
        connection: "open",
        opened: 1,
        host: "maps.example.com",
        waiting: [],
        old: false,
      });
      // The other computer counted a job that moved while it read. The list asks again.
      const empty = { applications: [], total: 1, more: false };
      await answers(page, COMPUTER_CHANNELS.ask, { state: "done", value: empty });
      await page.reload();
      await page.goto("applycalm://app/index.html#other");
      const computer = say("other.unnamed");
      const none = page.getByText(say("other.noApplications", { computer }));
      await shown(none);
      await answers(page, COMPUTER_CHANNELS.ask, { state: "refused" });
      await shown(page.getByText(say("other.listFailed", { computer })));
      assert.equal(await none.count(), 0);
      const found = { applications: [MAPS], total: 1, more: false };
      await answers(page, COMPUTER_CHANNELS.ask, { state: "done", value: found });
      await page.getByRole("button", { name: say("run.tryAgain"), exact: true }).click();
      await shown(page.locator("main").getByText(MAPS.company).first());
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
