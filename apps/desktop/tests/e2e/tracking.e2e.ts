// Tracking in the real app (PRD, Journey B step 9; DESIGN.md, The record of an application): Mark
// as applied opens the application's record beside the list, with the CV sent, the answers given,
// the job and its activity, and Move to moves it on. A move out of work stops the agent's turn.
// Claude chose these while the owner was away (Questions 16).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { toFill, turnsIn, untilEnded } from "./fill-steps.ts";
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
        const version = say("facts.cvVersion", { cv: "Support", version: shown(1) });
        await record.getByText(version, { exact: true }).first().waitFor();
        await record.getByText("resume.pdf", { exact: true }).waitFor();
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
