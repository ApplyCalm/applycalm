import assert from "node:assert/strict";
import { mkdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, JOB, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const background = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const form = forms.pageUrl("greenhouse");
const shots = join(import.meta.dirname, "../../dist/e2e/workspace-errors");
mkdirSync(shots, { recursive: true });

function refuseSave(db: DatabaseSync, action: "archive" | "posting") {
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec(
    action === "archive"
      ? `CREATE TRIGGER refuse_save BEFORE UPDATE OF status ON applications
       WHEN NEW.status = 'archived' BEGIN SELECT RAISE(ABORT, 'Archive refused'); END`
      : `CREATE TRIGGER refuse_save BEFORE UPDATE OF posting_checked_at ON applications
       BEGIN SELECT RAISE(ABORT, 'Posting refused'); END`,
  );
}

async function archiveRow(page: Page, say: Say) {
  const rows = page.getByRole("navigation", { name: say("frame.workingOn") });
  await rows.getByRole("link").filter({ hasText: JOB.role }).click({ button: "right" });
  const archive = { name: say("commands.archive"), exact: true };
  await page.getByRole("option", archive).click();
  const confirm = page.getByRole("alertdialog");
  await shown(confirm);
  await confirm.getByRole("button", archive).click();
}

async function archiveWorkspace(page: Page, say: Say) {
  await page.locator('header [data-part="status"]').click();
  await page.getByRole("option", { name: say("status.archived") }).click();
}

for (const language of ["en", "ar"] as const) {
  void test("a missing record has no posting to check in " + language, LIMIT, async () => {
    const app = await startApp(freshFolder("missing-posting-" + language), {
      language,
      appearance: "light",
    });
    const { page } = app;
    const say = messagesOf(language);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await page.evaluate(() => {
        location.hash = "#applications/999";
      });
      await shown(page.getByText(say("applications.none"), { exact: true }));
      await attachmentShot(page, join(shots, language + "-missing.png"));
      assert.equal(await page.evaluate(() => window.applycalm.getErrors()), undefined);
      assert.deepEqual(errors, []);
    } finally {
      await app.close();
    }
  });

  void test("two failed Archives keep both messages visible in " + language, LIMIT, async () => {
    const say = messagesOf(language);
    const second = firstTurnCalls(form).map((call) =>
      call.name === "ac_job_record" ? { ...call, arguments: { ...JOB, role: "Botanist" } } : call,
    );
    const app = await appWith("two-errors-" + language, language, [
      { calls: firstTurnCalls(form) },
      { calls: second },
    ]);
    const { page, userData } = app;
    const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
    try {
      refuseSave(db, "archive");
      const url = forms.pageUrl("employer");
      await send(page, say, url + "?planner");
      await siteCard(page, say, form);
      const rows = page.getByRole("navigation", { name: say("frame.workingOn") });
      await rows.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
      await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
      await send(page, say, url + "?botanist");
      await siteCard(page, say, form);
      await shown(rows.getByRole("link").filter({ hasText: "Botanist" }));
      await archiveRow(page, say);
      const named = page.getByRole("alert").filter({ hasText: JOB.role });
      await shown(named);
      await archiveWorkspace(page, say);
      const notice = page.locator('[data-part="error-notice"]');
      await shown(notice);
      renameSync(join(userData, "logs", "errors.log"), join(userData, "expected.log"));
      await attachmentShot(page, join(shots, language + "-both.png"));
      assert.equal(await named.count(), 1);
      await setPageSize(page, { width: 960, height: 640 });
      await shown(named);
      await shown(notice);
      await attachmentShot(page, join(shots, language + "-small.png"));
      const dismiss = { name: say("errors.dismiss") };
      await named.getByRole("button", dismiss).click();
      await shown(named, { state: "detached" });
      await shown(notice);
      assert.equal((await page.evaluate(() => window.applycalm.getErrors()))?.count, 1);
      await notice.getByRole("button", dismiss).click();
      await shown(notice, { state: "detached" });
    } finally {
      db.close();
      await app.close();
    }
  });

  void test("a failed sidebar Archive names the previous job in " + language, LIMIT, async () => {
    const say = messagesOf(language);
    const app = await appWith("row-archive-" + language, language, [
      { calls: firstTurnCalls(form) },
    ]);
    const { page, userData } = app;
    const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
    try {
      refuseSave(db, "archive");
      await send(page, say, forms.pageUrl("employer"));
      await siteCard(page, say, form);
      const id = shownId(page);
      const rows = page.getByRole("navigation", { name: say("frame.workingOn") });
      await rows.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
      await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
      const before = page.url();
      await archiveRow(page, say);
      const alert = page.getByRole("alert").filter({ hasText: /\S/u });
      await shown(alert);
      assert.ok((await alert.textContent())?.includes(JOB.role));
      assert.equal(page.url(), before);
      const record = await page.evaluate((key) => window.applycalm.getRecord(key), id);
      assert.equal(record.application.status, "needsYou");
      await attachmentShot(page, join(shots, language + "-row.png"));
      await alert.getByRole("button", { name: say("errors.dismiss") }).click();
      await shown(alert, { state: "detached" });
    } finally {
      db.close();
      await app.close();
    }
  });

  for (const action of ["archive", "posting"] as const) {
    void test(
      `a failed ${action} save leaves the workspace open in ${language}`,
      LIMIT,
      async () => {
        const say = messagesOf(language);
        const posting = `${forms.pageUrl("employer")}?posting=${action}-${language}`;
        const app = await appWith(`${action}-error-${language}`, language, [
          { calls: firstTurnCalls(form) },
        ]);
        const { page, userData } = app;
        const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        try {
          refuseSave(db, action);
          await send(page, say, posting);
          await siteCard(page, say, form);
          const id = shownId(page);
          if (action === "archive") await archiveWorkspace(page, say);
          const notice = page.locator('[data-part="error-notice"]');
          await shown(notice, { timeout: STEP_MS });
          await attachmentShot(page, join(shots, `${language}-${action}.png`));
          assert.deepEqual(errors, []);
          const log = join(userData, "expected.log");
          renameSync(join(userData, "logs", "errors.log"), log);
          const expected =
            action === "archive"
              ? / jobAction\n.*Archive refused/s
              : / jobAction\n.*Posting refused/s;
          assert.match(readFileSync(log, "utf8"), expected);
          assert.equal((await page.evaluate(() => window.applycalm.getErrors()))?.count, 1);
          assert.equal(shownId(page), id);
          const view = await page.evaluate((job) => window.applycalm.getJob(job), id);
          assert.equal(view.application.status, "needsYou");
          db.exec("DROP TRIGGER refuse_save");
          await notice.getByRole("button", { name: say("errors.dismiss") }).click();
          await shown(notice, { state: "detached" });
          if (action === "archive") {
            await archiveWorkspace(page, say);
            await shown(page.locator('[data-part="record"]'));
          } else {
            forms.closePosting(posting);
            await page.evaluate((job) => window.applycalm.checkPosting(job), id);
            await shown(page.locator("header [data-posting]"));
          }
        } finally {
          db.close();
          await app.close();
        }
      },
    );
  }
}

void test("the app never came to the front", background);
