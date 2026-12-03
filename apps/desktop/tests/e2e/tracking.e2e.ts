// Tracking in the real app (PRD, Journey B step 9; DESIGN.md, The record of an application): Mark
// as applied opens the application's record beside the list, with the CV sent, the answers given,
// the job and its activity, and Move to moves it on. A move out of work stops the agent's turn.
// Show the CV draws the CV as it was saved. Claude chose these while the owner was away (Questions
// 16 and 25).
import assert from "node:assert/strict";
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { isolated } from "../../src/renderer/format.ts";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { SUMMARY, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { JOB, send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { ANSWER, ANSWERED_TURN, ASK_TURN, WHY } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");

/** The record beside the list, once the page shows it. */
async function recordOf(page: Page) {
  const record = page.locator('section[data-part="record"]');
  await record.waitFor({ timeout: STEP_MS });
  return record;
}

/** Moves the application `where` shows to `status` with its "Move to" menu. */
async function moveTo(page: Page, where: string, say: Say, status: string) {
  await page.locator(`${where} [data-part="status"]`).click();
  await page.getByRole("menuitemradio", { name: say(`status.${status}`) }).click();
}

/** Presses the record's Show the CV, and waits until its sheet is drawn or says it failed. */
async function showSavedCv(page: Page, say: Say) {
  const record = await recordOf(page);
  await record.getByRole("button", { name: say("record.showCv") }).click({ timeout: STEP_MS });
  const sheet = record.locator('[data-sheet][aria-busy="false"]');
  await sheet.waitFor({ timeout: STEP_MS });
  return sheet;
}

/** Shows the record's CV, and checks it is the one the tailoring saved. Gives its application. */
async function checkSavedCv(page: Page, say: Say): Promise<string> {
  const sheet = await showSavedCv(page, say);
  assert.equal(
    await sheet.getByRole("img").getAttribute("alt"),
    say("cvs.sheet", { name: "resume.pdf" }),
  );
  const [sent] = await page.evaluate(() => window.applycalm.listApplications());
  const id = sent?.id ?? "";
  const saved = await page.evaluate((application) => window.applycalm.savedCv(application), id);
  assert.equal(saved.summary, SUMMARY);
  return id;
}

/**
 * Removes every resume.json under the app's workspace folder, opens the list and then the record
 * of application `id` again, so it reads anew, and checks its sheet says the CV failed.
 */
async function checkCvGone(
  page: Page,
  say: Say,
  { userData, id }: { userData: string; id: string },
) {
  const folder = join(userData, "workspace");
  for (const path of readdirSync(folder, { recursive: true, encoding: "utf8" }))
    if (path.endsWith("resume.json")) rmSync(join(folder, path));
  await page.evaluate(() => {
    location.hash = "#applications";
  });
  await page
    .locator('section[data-part="record"]')
    .waitFor({ state: "detached", timeout: STEP_MS });
  await page.evaluate((application) => {
    location.hash = `#applications/${application}`;
  }, id);
  const failed = await showSavedCv(page, say);
  assert.equal(await failed.innerText(), say("cvs.sheetFailed"));
}

/** What Activity lists, each line's words without its day. */
const activity = (page: Page) =>
  page.locator('section[data-part="record"] ol li span:last-child').allTextContents();

/** Reads application `id` until its last run ended as `ending` says, as "ended: byPerson". */
async function untilRunEnded(page: Page, id: string, ending: string): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const ended = async (): Promise<void> => {
    const { runs } = await page.evaluate((shown) => window.applycalm.getJob(shown), id);
    const last = runs.at(-1)?.events.at(-1);
    if (last?.kind === "ended" && `${runs.at(-1)?.state}: ${last.reason}` === ending) return;
    if (Date.now() > deadline) throw new Error(`The last run did not end as ${ending} in time`);
    await ended();
  };
  await ended();
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Mark as applied opens the record of what was sent, and Move to moves it on`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [ASK_TURN, ANSWERED_TURN]);
      const app = await appWith(`tracking-${language}`, language, turns);
      const say = messagesOf(language);
      const shown = (value: number) => new Intl.NumberFormat(language).format(value);
      try {
        const { page } = app;
        await toFill(page, say, FORM);
        const card = page.locator("article").filter({ hasText: say("question.title") });
        await card.getByRole("textbox", { name: say("question.answer") }).fill(ANSWER);
        await card.getByRole("button", { name: say("question.send") }).click({ timeout: STEP_MS });
        await page
          .locator("article")
          .filter({ hasText: say("ready.filled") })
          .waitFor({ timeout: STEP_MS });
        await untilEnded(page, "ended");
        const header = page.locator("header");
        await header.getByRole("button", { name: say("workspace.markApplied") }).click();
        const record = await recordOf(page);
        await record.getByRole("heading", { name: JOB.role }).waitFor();
        assert.equal(
          await record.locator('[data-part="status"]').textContent(),
          `${say("workspace.status")}${say("status.applied")}`,
        );
        const version = say("facts.cvVersion", { cv: isolated("Support"), version: shown(1) });
        await record.getByText(version, { exact: true }).first().waitFor();
        await record.getByText("resume.pdf", { exact: true }).waitFor();
        const id = await checkSavedCv(page, say);
        await record.getByText(WHY, { exact: true }).waitFor();
        await record.getByText(ANSWER, { exact: true }).waitFor();
        await record.getByText(JOB.description, { exact: true }).waitFor();
        assert.deepEqual(await activity(page), [say("record.saved"), say("record.applied")]);
        const row = page.locator('main a[aria-current="true"]');
        await row.filter({ hasText: JOB.role }).waitFor();
        await moveTo(page, 'section[data-part="record"]', say, "interview");
        const moved = say("record.moved", { status: say("status.interview") });
        await record.getByText(moved, { exact: true }).waitFor({ timeout: STEP_MS });
        assert.deepEqual(await activity(page), [say("record.saved"), say("record.applied"), moved]);
        const [application] = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(application?.status, "interview");
        // The list read after the move counts the row's last change from then, not from before.
        const none = new Intl.NumberFormat(language, {
          style: "unit",
          unit: "minute",
          unitDisplay: "narrow",
        }).format(0);
        assert.equal(await row.locator(".tabular-nums").innerText(), none);
        await checkCvGone(page, say, { userData: app.userData, id });
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "Move to Archived while the agent works stops its turn, and no turn follows",
  LIMIT,
  async () => {
    // The first turn opens the job, then works until it is stopped.
    const turns = [
      {
        calls: [{ name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } }],
        waits: true,
      },
    ];
    const app = await appWith("tracking-archived", "en", turns);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, LINK);
      await page.getByRole("button", { name: say("composer.stop") }).waitFor({ timeout: STEP_MS });
      const id = shownId(page);
      await moveTo(page, "header", say, "archived");
      const record = await recordOf(page);
      await record.getByRole("heading", { name: say("start.newApplication") }).waitFor();
      await untilRunEnded(page, id, "ended: byPerson");
      assert.deepEqual(await activity(page), [
        say("record.saved"),
        say("record.moved", { status: say("status.archived") }),
      ]);
      const { runs } = await page.evaluate((shown) => window.applycalm.getJob(shown), id);
      assert.equal(runs.length, 1);
      const [application] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(application?.status, "archived");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

void test("the form server stops", async () => {
  await forms.close();
});
