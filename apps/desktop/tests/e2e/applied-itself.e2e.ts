// The person sends their application in the real app (PRD, Journey B step 9): once its page says it
// arrived, the application moves to Applied by itself, on a form no playbook knows, and the feed
// offers the way back. A form that ends unclear moves nothing, and its line offers Mark as applied.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, type RunningApp, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { handoff, read, tabPage, toFill, turnsIn, type } from "./fill-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const shots = fileURLToPath(new URL("../../dist/e2e/applied-itself", import.meta.url));
mkdirSync(shots, { recursive: true });

const PAGE = forms.pageUrl("person-sends");
const SITE = new URL(PAGE).host;
// Made-up data only (AGENTS.md, rule 8).
const DONE = "The form is filled. Read it, then press Submit application yourself.";
const FILL = { calls: [read, type("Full name", "Rana Example"), handoff("ready_to_submit", DONE)] };

const statusNow = (page: Page) =>
  page.evaluate(async () => (await window.applycalm.listApplications())[0]?.status);
/** Pictures of the feed's line in both looks, for the eye. */
async function pictures(page: Page, name: string) {
  await line(page).last().scrollIntoViewIfNeeded();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: join(shots, `${name}-${colorScheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: null });
}
/** What the feed tells a screen reader of the last form the person sent. */
const said = (page: Page) => page.locator('[data-part="sent-said"]').textContent();
const line = (page: Page) => page.locator('[data-part="sent-form"]');

/** The person's own press on the form's Submit, once the agent handed the form over. */
async function submits(app: RunningApp, say: Say, form: string) {
  await toFill(app.page, say, form, "handoff");
  await tabPage(app, form).getByRole("button", { name: "Submit application" }).click();
}

void test(
  "in ar, a form the site confirms moves its application to Applied, and the line moves it back",
  LIMIT,
  async () => {
    const form = `${PAGE}#script=/sent/json`;
    const app = await appWith("applied-ar", "ar", turnsIn("ar", form, [FILL]));
    const say = messagesOf("ar");
    try {
      const { page } = app;
      await submits(app, say, form);
      await shown(line(page).getByText(say("feed.applied", { site: SITE })), {
        timeout: STEP_MS,
      });
      assert.equal(await statusNow(page), "applied");
      assert.equal(await said(page), say("feed.applied", { site: SITE }));
      const next = line(page).getByRole("link");
      assert.deepEqual(await next.allTextContents(), [
        say("feed.seeApplications"),
        say("feed.another"),
      ]);
      assert.deepEqual(
        await next.evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
        ["#applications", "#workspace/new"],
      );
      await pictures(page, "applied-ar");
      // The card over it keeps what was filled, and no longer says ready or offers the form.
      const card = page.locator("article").filter({ hasText: say("ready.filled") });
      await shown(card.getByText(say("ready.record"), { exact: true }));
      assert.equal(await card.getByRole("button").count(), 0);
      const mark = page.getByRole("button", { name: say("workspace.markApplied") });
      assert.equal(await mark.count(), 0, "an application in Applied has nothing to mark");
      // The record keeps the day, the CV sent and the job, and says the site confirmed it.
      const id = await page.evaluate(
        async () => (await window.applycalm.listApplications())[0]?.id ?? "",
      );
      const record = await page.evaluate((of) => window.applycalm.getRecord(of), id);
      assert.equal(record.moves.at(-1)?.site, SITE);
      assert.equal(record.cv?.file, "resume.pdf");
      assert.ok(record.job !== null);
      const back = say("feed.moveBack", { status: say("status.ready") });
      await line(page).getByRole("button", { name: back }).click();
      await shown(line(page).getByRole("button"), { state: "detached", timeout: STEP_MS });
      assert.equal(await statusNow(page), "ready");
      // Opened again, the application reads no old line out.
      await page.evaluate(() => {
        location.hash = "#applications";
      });
      await shown(page.locator('[data-screen="applications"]'), { timeout: STEP_MS });
      await page
        .locator(`[data-part=sidebar] nav[aria-labelledby] a[href="#workspace/${id}"]`)
        .click();
      await shown(line(page), { timeout: STEP_MS });
      assert.equal(await said(page), "");
    } finally {
      await app.close();
    }
  },
);

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a form that comes back with errors moves nothing, and its line offers Mark as applied`,
    LIMIT,
    async () => {
      const form = `${PAGE}#loads=/sent/error`;
      const app = await appWith(`unclear-${language}`, language, turnsIn(language, form, [FILL]));
      const say = messagesOf(language);
      try {
        const { page } = app;
        await submits(app, say, form);
        const asks = say("feed.maybeSent", { site: SITE });
        await shown(line(page).getByText(asks), { timeout: STEP_MS });
        assert.equal(await statusNow(page), "ready");
        assert.equal(await said(page), asks);
        await pictures(page, `unclear-${language}`);
        const mark = page.getByRole("button", { name: say("workspace.markApplied") });
        assert.equal(await mark.count(), 1, "the header leaves the button to the line");
        // It is the one main action: the form that may have been sent leads no more.
        const main = page.locator("[data-part=feed] button.bg-action, header button.bg-action");
        assert.deepEqual(await main.allTextContents(), [say("workspace.markApplied")]);
        const card = page.locator("article").filter({ hasText: say("ready.filled") });
        await shown(card.getByText(say("ready.record"), { exact: true }));
        await shown(card.getByRole("button", { name: say("ready.review") }));
        await mark.click();
        const record = page.locator('section[data-part="record"]');
        await shown(record, { timeout: STEP_MS });
        // The record says where the application is and what comes next, this one time.
        const next = record.locator("[data-part=just-applied]");
        await shown(next.getByText(say("record.appliedNext"), { exact: true }));
        const another = next.getByRole("link", { name: say("feed.another") });
        assert.equal(await another.getAttribute("href"), "#workspace/new");
        for (const colorScheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme });
          await page.screenshot({ path: join(shots, `record-${language}-${colorScheme}.png`) });
        }
        await page.emulateMedia({ colorScheme: null });
        assert.equal(await statusNow(page), "applied");
        await another.click();
        await shown(page.locator("#composer"), { timeout: STEP_MS });
        await page.evaluate(() => history.back());
        await shown(record, { timeout: STEP_MS });
        assert.equal(await next.count(), 0);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
