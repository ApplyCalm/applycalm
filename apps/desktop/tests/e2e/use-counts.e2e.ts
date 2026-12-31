// The counts of use in Settings, Your data (ARCHITECTURE §9), in the real app with a stand-in
// of ApplyCalm's own server: off at first, all that goes out on one page, and a day sent once it is
// over. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts use-counts
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { USE_COUNTS_FILE } from "../../src/main/use-counts.ts";
import { freshFolder, LIMIT, openSettings, shown, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";
import { startServer } from "./server-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const { server, address, close } = await startServer();
after(close);

const SHOTS = join(import.meta.dirname, "../../dist/e2e/use-counts");
mkdirSync(SHOTS, { recursive: true });
const shot = (page: Page, name: string) => page.screenshot({ path: join(SHOTS, `${name}.png`) });

const two = (n: number) => String(n).padStart(2, "0");
/** This time of the day that is `before` days ago. */
const daysAgo = (before: number) => {
  const now = new Date();
  now.setDate(now.getDate() - before);
  return now;
};
const dayOf = (at: Date) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;

const countsRow = (page: Page) => page.locator("[data-part=use-counts]");
const choice = (page: Page, say: Say, which: "on" | "off") =>
  countsRow(page).getByRole("radio", { name: say(`settings.counts.${which}`), exact: true });

/** Settings is a dialog too, so this one goes by its name. */
const dayDialog = (page: Page, say: Say) =>
  page.getByRole("dialog", { name: say("settings.counts.title") });

/** Opens the page of what goes out today, and gives what it says of `line`. */
async function sees(page: Page, say: Say, line: string): Promise<string> {
  await countsRow(page)
    .getByRole("button", { name: say("settings.counts.see"), exact: true })
    .click();
  const dialog = dayDialog(page, say);
  await shown(dialog);
  return dialog
    .locator("div", { has: page.getByText(line, { exact: true }) })
    .last()
    .innerText();
}
const closes = async (page: Page, say: Say) => {
  await page
    .getByRole("button", { name: say("settings.counts.close"), exact: true })
    .last()
    .click();
  await shown(dayDialog(page, say), { state: "detached" });
};

void test(
  "the counts are off at first, show all that goes out, and send a day once it is over",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("use-counts");
    const file = join(folder, USE_COUNTS_FILE);
    const here = { APPLYCALM_SERVER: address };
    const app = await startApp(folder, { language: "en", appearance: "light" }, here);
    try {
      await openSettings(app.page, "data");
      await shown(countsRow(app.page));
      assert.equal(await choice(app.page, say, "off").isChecked(), true);
      assert.match(await sees(app.page, say, say("settings.counts.started")), /\n0$/u);
      await shown(app.page.getByText(say("settings.counts.soFarOff")));
      await shot(app.page, "seen-en");
      await closes(app.page, say);
      assert.deepEqual([existsSync(file), server.versions.size], [false, 0]);

      await choice(app.page, say, "on").click();
      await until("days that wait", () => existsSync(file) || undefined);
      await sees(app.page, say, say("settings.counts.started"));
      await shown(app.page.getByText(say("settings.counts.soFar")));
      await closes(app.page, say);
      await countsRow(app.page).scrollIntoViewIfNeeded();
      await shot(app.page, "row-en");
      assert.equal(server.days.length, 0, "today is not over");
    } finally {
      await app.close();
    }

    // As if the person had turned it on two days ago and used the app yesterday.
    const yesterday = dayOf(daysAgo(1));
    const since = daysAgo(2).toISOString();
    const waiting = [{ day: yesterday, from: daysAgo(1).toISOString(), version: "0.0.1" }];
    writeFileSync(file, `${JSON.stringify({ since, waiting })}\n`);
    const arabic = messagesOf("ar");
    const settings = JSON.parse(readFileSync(join(folder, "settings.json"), "utf8"));
    const later = await startApp(folder, { ...settings, language: "ar", appearance: "dark" }, here);
    try {
      const day = await until("day", () => server.days[0]);
      assert.deepEqual([day.day, day.language, day.first.ever], [yesterday, "ar", true]);
      // Nothing beside the day says what computer it is of.
      const beside = ["user-agent", "accept-language", "cookie", "traceparent", "b3"];
      assert.deepEqual(
        beside.map((name) => server.headers.get(name)),
        ["ApplyCalm", "*", null, null, null],
      );
      await openSettings(later.page, "data");
      assert.equal(await choice(later.page, arabic, "on").isChecked(), true);
      await sees(later.page, arabic, arabic("settings.counts.started"));
      await shot(later.page, "seen-ar");
      await closes(later.page, arabic);
      await countsRow(later.page).scrollIntoViewIfNeeded();
      await shot(later.page, "row-ar");
      await choice(later.page, arabic, "off").click();
      await until("no days left", () => !existsSync(file) || undefined);
      assert.equal(server.days.length, 1);
    } finally {
      await later.close();
    }
    neverInFront();
  },
);

void test("a build without the server's address does not speak of the counts", LIMIT, async () => {
  const app = await startApp(freshFolder("no-use-counts"), { language: "en", appearance: "light" });
  try {
    await openSettings(app.page, "data");
    await shown(app.page.getByText(messagesOf("en")("settings.data.exportTitle"), { exact: true }));
    assert.equal(await countsRow(app.page).count(), 0);
  } finally {
    await app.close();
  }
});
