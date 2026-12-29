// Report a problem, when the person takes the report back while the app still reads it, and when
// the app can't read their profile. The hidden run writes each link to a file and opens no GitHub.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts problem-press
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, openSettings, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();

const dialogOf = (page: Page, say: Say) =>
  page.getByRole("dialog", { name: say("report.title"), exact: true });
const field = (page: Page, say: Say, key: string) =>
  dialogOf(page, say).getByRole("textbox", { name: say(key), exact: true });
const button = (page: Page, say: Say, key: string) =>
  dialogOf(page, say).getByRole("button", { name: say(key), exact: true });
const says = (page: Page, say: Say, key: string) =>
  shown(dialogOf(page, say).getByText(say(key), { exact: true }), { timeout: STEP_MS });

async function openReport(page: Page, say: Say): Promise<void> {
  await page.getByRole("button", { name: say("settings.data.report"), exact: true }).click();
  await shown(field(page, say, "report.details").and(page.locator(":enabled")));
}

const titlesOf = (userData: string): readonly (string | null)[] => {
  const file = join(userData, "opened-links");
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, "utf8").split("\n");
  return lines.filter((line) => line !== "").map((line) => new URL(line).searchParams.get("title"));
};

/** Types a title, presses Open and at once does `then`, all before the app's check can answer. */
const pressAndTakeBack = (page: Page, say: Say, title: string, then: string) =>
  field(page, say, "report.titleField").evaluate(
    async (input, { typed, open, next }) => {
      if (!(input instanceof HTMLInputElement)) throw new Error("No field to type in");
      input.setRangeText(typed);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await Promise.resolve();
      const buttons = [...document.querySelectorAll("button")];
      for (const words of [open, next]) buttons.find((one) => one.textContent === words)?.click();
    },
    { typed: title, open: say("report.open"), next: say(then) },
  );

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a report taken back during its check goes nowhere`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`report-press-${language}`);
      const app = await startApp(userData, { language, appearance: "light" });
      try {
        const { page } = app;
        await openSettings(page, "data");
        await openReport(page, say);
        await pressAndTakeBack(page, say, "Cleared", "report.clear");
        await shown(button(page, say, "report.open").and(page.locator(":enabled")));
        await pressAndTakeBack(page, say, "Closed", "report.close");
        await shown(dialogOf(page, say), { state: "hidden" });
        await openReport(page, say);
        // The next report that goes is the first one the browser gets.
        await field(page, say, "report.titleField").fill("Sent");
        await button(page, say, "report.open").click();
        await says(page, say, "report.opened");
        assert.deepEqual(titlesOf(userData), ["Sent"]);

        // With a workspace it can't read, the app says what it did not look for and still opens.
        const file = new DatabaseSync(join(userData, "workspace", "applycalm.db"));
        try {
          file.exec("ALTER TABLE applications RENAME TO applications_gone");
        } finally {
          file.close();
        }
        await field(page, say, "report.titleField").fill("Unread");
        await says(page, say, "report.personUnread");
        await button(page, say, "report.open").click();
        await says(page, say, "report.opened");
        assert.deepEqual(titlesOf(userData), ["Sent", "Unread"]);
      } finally {
        await app.close();
      }
    },
  );

void test("the app stayed in the background", neverInFront);
