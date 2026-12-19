import assert from "node:assert/strict";
import { mkdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, JOB, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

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

for (const language of ["en", "ar"] as const) {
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
      await rows.getByRole("link").filter({ hasText: JOB.role }).click({ button: "right" });
      const archive = { name: say("commands.archive"), exact: true };
      await page.getByRole("option", archive).click();
      const confirm = page.getByRole("alertdialog");
      await shown(confirm);
      await confirm.getByRole("button", archive).click();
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
          const archive = async () => {
            await page.locator('header [data-part="status"]').click();
            await page.getByRole("option", { name: say("status.archived") }).click();
          };
          if (action === "archive") await archive();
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
            await archive();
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
