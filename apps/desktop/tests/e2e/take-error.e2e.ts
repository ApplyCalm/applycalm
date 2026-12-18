import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import type { Page } from "playwright-core";
import { browserBar, read, tabPage, toFill, turnsIn, type } from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const background = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const form = forms.pageUrl("greenhouse");
const shots = join(import.meta.dirname, "../../dist/e2e/take-error");
mkdirSync(shots, { recursive: true });

async function waitForStop(asked: string) {
  const deadline = Date.now() + STEP_MS;
  while (!existsSync(asked)) {
    if (Date.now() > deadline) throw new Error("The harness did not receive Stop");
    await setImmediate();
  }
}

// Restore the table before the turn saves its end. Only the handoff lookup should fail.
async function failLookup(folder: string, asked: string, take: () => Promise<void>) {
  const db = new DatabaseSync(join(folder, "workspace", DATABASE_FILE));
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec("ALTER TABLE agent_runs RENAME TO unavailable_runs");
    try {
      await take();
      await waitForStop(asked);
    } finally {
      db.exec("ALTER TABLE unavailable_runs RENAME TO agent_runs");
    }
  } finally {
    db.close();
  }
}

async function checkSmallWindow(page: Page, language: string) {
  await setPageSize(page, { width: 960, height: 640 });
  const title = page.locator("#add-job");
  await shown(title);
  await attachmentShot(page, join(shots, language + "-small.png"));
  assert.ok(
    await title.evaluate((node) => {
      const panel = node.parentElement;
      return (
        panel !== null && node.getBoundingClientRect().top >= panel.getBoundingClientRect().top
      );
    }),
    "The error notice must leave the Add a job heading in view",
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `a failed handoff lookup from Take control reaches the error notice in ${language}`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder("take-cues-" + language);
      const stopAsked = join(folder, "asked");
      const stopsWhen = join(folder, "release");
      const fill = {
        calls: [read, type("First name *", "Rana")],
        waits: true,
        stopAsked,
        stopsWhen,
      };
      const app = await appWith(
        "take-error-" + language,
        language,
        turnsIn(language, form, [fill]),
      );
      const { page } = app;
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await toFill(page, say, form);
        const job = shownId(page);
        const rows = page.getByRole("navigation", { name: say("frame.workingOn") });
        await rows.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
        await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
        const bar = browserBar(page);
        const take = bar.getByRole("button", { name: say("browser.takeControl") });
        await shown(take);
        await failLookup(app.userData, stopAsked, () => take.click());
        await shown(bar.getByText(say("browser.personDriving")));
        writeFileSync(stopsWhen, "");
        await shown(bar.getByRole("button", { name: say("browser.saveJob"), disabled: false }));
        const notice = page.locator('[data-part="error-notice"]');
        await shown(notice, { timeout: STEP_MS });
        const log = join(app.userData, "logs", "errors.log");
        const expected = join(folder, "expected.log");
        renameSync(log, expected);
        assert.match(readFileSync(expected, "utf8"), / takeControl\n.*no such table: agent_runs/s);
        assert.equal((await page.evaluate(() => window.applycalm.getErrors()))?.count, 1);
        await attachmentShot(page, join(shots, language + "-notice.png"));
        await checkSmallWindow(page, language);
        await notice.getByRole("button", { name: say("errors.dismiss") }).click();
        await shown(notice, { state: "detached" });
        const view = await page.evaluate((id) => window.applycalm.getJob(id), job);
        assert.equal(view.working, false);
        const end = view.runs.at(-1)?.events.at(-1);
        assert.ok(end?.kind === "ended" && end.reason === "tookControl");
        assert.equal(await tabPage(app, form).locator("#first_name").inputValue(), "Rana");
        assert.deepEqual(errors, []);
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        writeFileSync(stopsWhen, "");
        await app.close();
      }
    },
  );
}

void test("the app never came to the front", background);
