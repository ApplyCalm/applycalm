// A filled form whose page closed with the app (Next 888): the ready card says that what was filled
// is gone from the site, and has a button for each way on. One opens the page with nothing filled
// in. The other has the agent fill it again, which stops before Submit as the first fill did. The AI
// is the scripted stand-in and the pages come from the local server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts gone-form
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  LIMIT,
  type RunningApp,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { appWith } from "./fit-steps.ts";
import {
  browserBar,
  handoff,
  read,
  tabPage,
  toFill,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { runsShown, shownId, toldTasks, untilStatus } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = fileURLToPath(new URL("../../dist/e2e/gone-form", import.meta.url));
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
// Made-up data only (AGENTS.md, rule 8).
const NAME = "First name *";
const FILL = { calls: [read, type(NAME, "Rana"), handoff("ready_to_submit", "Read the form.")] };
const toForm = { name: "ac_browser_navigate", arguments: { target: { kind: "confirmed-form" } } };
const REFILL = { calls: [toForm, ...FILL.calls] };
// The agent opens the form again and works on, until the person stops it.
const STOPPED = { calls: [toForm, read], waits: true };

const SENT_FILL = {
  calls: [read, type("Full name", "Rana Example"), handoff("ready_to_submit", "Read the form.")],
};

const cards = (page: Page, say: Say) =>
  page.locator("article").filter({ hasText: say("ready.filled") });

/** Pictures of the card in both looks, for the eye. */
async function pictures(page: Page, name: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: join(shots, `${name}-${colorScheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: null });
}

async function openJob(page: Page, id: string) {
  await page.evaluate((application) => {
    location.hash = `#workspace/${application}`;
  }, id);
  await shown(page.locator("[data-part=feed]"), { timeout: STEP_MS });
}

/** Starts the app again on its data. The stand-in counts its turns from the start of each session. */
const restarted = (userData: string, language: "en" | "ar") => {
  writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns: [STOPPED, REFILL] }));
  return startApp(userData, { language, appearance: "light" });
};

/** The form's tab in the browser's strip, while it is the one on show. */
const onShow = (page: Page) =>
  browserBar(page).locator("[aria-current=true]", {
    hasText: "Job Application for Support Engineer at Orchard Lane",
  });

/** The form's page opens another tab beside it, which then shows, as a search result's does. */
async function opensAnother(app: RunningApp) {
  const { page } = app;
  const form = tabPage(app, FORM);
  await form.evaluate(() => window.open("/account") !== null);
  await shown(browserBar(page).locator("[aria-current=true]", { hasText: "account" }), {
    timeout: STEP_MS,
  });
}

/** The person stops the agent while it fills again: the form is still gone, and never reads as ready. */
async function stopsEarly(page: Page, say: Say, language: string) {
  const card = cards(page, say);
  await card.getByRole("button", { name: say("ready.fillAgain") }).click();
  await shown(card.getByText(say("ready.filling"), { exact: true }), { timeout: STEP_MS });
  assert.equal(await card.getByRole("button").count(), 0);
  await pictures(page, `${language}-filling`);
  await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
  await shown(card.getByText(say("ready.gone"), { exact: true }), { timeout: STEP_MS });
  await shown(card.getByRole("button", { name: say("ready.fillAgain") }));
  assert.equal(await card.getByText(say("status.ready"), { exact: true }).count(), 0);
  await pictures(page, `${language}-stopped`);
}

const submitted = () => forms.requests.filter((request) => request.submit);

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a filled form gone with the app opens again empty, and is filled again on a press alone`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [FILL]);
      const app = await appWith(`gone-form-${language}`, language, turns);
      const say = messagesOf(language);
      let id = "";
      try {
        await toFill(app.page, say, FORM);
        await shown(cards(app.page, say), { timeout: STEP_MS });
        await untilEnded(app.page, "ended");
        await shown(cards(app.page, say).getByText(say("status.ready"), { exact: true }));
        id = shownId(app.page);
      } finally {
        await app.close();
      }
      const ran = toldTasks(app.userData).length;
      const again = await restarted(app.userData, language);
      const { page } = again;
      try {
        await openJob(page, id);
        const card = cards(page, say);
        await shown(card.getByText(say("ready.gone"), { exact: true }), { timeout: STEP_MS });
        await shown(card.getByText(say("ready.goneFills"), { exact: true }));
        assert.equal(await card.getByRole("button", { name: say("ready.review") }).count(), 0);
        const fill = card.getByRole("button", { name: say("ready.fillAgain") });
        assert.equal(await fill.evaluate((button) => button.matches(".bg-action")), true);
        await pictures(page, `${language}-gone`);

        // The page opens with nothing filled in, and no turn of the agent's starts for it.
        await card.getByRole("button", { name: say("ready.openPage") }).click();
        await shown(onShow(page), { timeout: STEP_MS });
        const field = tabPage(again, FORM).getByLabel(NAME.replace(" *", "")).first();
        assert.equal(await field.inputValue(), "");
        await field.fill("Rana, by hand");
        // Over a page the person fills in themselves the agent's fill is no main step any more.
        await shown(card.getByText(say("ready.goneOpened"), { exact: true }), { timeout: STEP_MS });
        assert.equal(await fill.evaluate((button) => button.matches(".bg-action")), false);
        // A second press shows the page that is open, with what the person typed there.
        await opensAnother(again);
        await card.getByRole("button", { name: say("ready.openPage") }).click();
        await shown(onShow(page));
        assert.equal(await field.inputValue(), "Rana, by hand");
        assert.equal(await card.getByRole("alert").count(), 0);
        assert.equal((await runsShown(page)).length, ran - 1);
        await pictures(page, `${language}-opened`);

        await stopsEarly(page, say, language);
        await fill.click();
        await until("the form filled again", async () =>
          (await cards(page, say).count()) === 2 ? true : undefined,
        );
        await untilEnded(page, "ended");
        const last = cards(page, say).nth(1);
        await shown(last.getByText(say("status.ready"), { exact: true }), { timeout: STEP_MS });
        const review = last.getByRole("button", { name: say("ready.review") });
        assert.equal(await review.evaluate((button) => button.matches(".bg-action")), true);
        assert.equal(await fill.count(), 0);
        assert.equal(await field.inputValue(), "Rana");
        assert.equal(toldTasks(app.userData).length, ran + 2);
        await last.scrollIntoViewIfNeeded();
        await pictures(page, `${language}-filled`);
        assert.deepEqual(submitted(), [], "only the person sends a form");
      } finally {
        await again.close();
      }
    },
  );

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a site taken back in Settings is confirmed again from the card, and a send on the opened page counts`,
    LIMIT,
    async () => {
      const form = `${forms.pageUrl("person-sends")}#script=/sent/json`;
      const app = await appWith(
        `gone-form-site-${language}`,
        language,
        turnsIn(language, form, [SENT_FILL]),
      );
      const say = messagesOf(language);
      let id = "";
      try {
        await toFill(app.page, say, form, "handoff");
        await shown(cards(app.page, say), { timeout: STEP_MS });
        await untilEnded(app.page, "ended");
        id = shownId(app.page);
      } finally {
        await app.close();
      }
      const again = await restarted(app.userData, language);
      const { page } = again;
      try {
        await page.evaluate(async () => {
          const sites = await window.applycalm.listConfirmedSites();
          for (const site of sites) await window.applycalm.revokeConfirmedSite(site.id);
        });
        await openJob(page, id);
        const card = cards(page, say);
        await card.getByRole("button", { name: say("ready.openPage") }).click({ timeout: STEP_MS });
        await shown(card.getByText(say("ready.siteTaken"), { exact: true }), { timeout: STEP_MS });
        await pictures(page, `${language}-site-taken`);
        await card.getByRole("button", { name: say("ready.confirmSite") }).click();
        const ask = page.locator("[data-part=site-ask]");
        await shown(ask, { timeout: STEP_MS });
        assert.equal(await card.getByRole("button").count(), 0, "the card about the site leads");
        await pictures(page, `${language}-site-again`);
        await ask.getByRole("button", { name: say("site.confirm") }).click();
        await shown(card.getByRole("button", { name: say("ready.fillAgain") }), {
          timeout: STEP_MS,
        });
        // Another page stands in the first tab, with one it opened on show over it.
        const field = page.getByRole("textbox", { name: say("browser.address") });
        await field.fill(FORM);
        await field.press("Enter");
        await shown(onShow(page), { timeout: STEP_MS });
        await opensAnother(again);
        await card.getByRole("button", { name: say("ready.openPage") }).click();
        await shown(card.getByText(say("ready.goneOpened"), { exact: true }), { timeout: STEP_MS });
        const strip = browserBar(page).getByRole("list", { name: say("browser.tabs") });
        await shown(strip.getByRole("listitem").first().locator("[aria-current=true]"));
        await tabPage(again, form).getByRole("button", { name: "Submit application" }).click();
        await untilStatus(page, "applied");
        await shown(card.getByText(say("ready.record"), { exact: true }), { timeout: STEP_MS });
        assert.equal(await card.getByRole("button").count(), 0);
      } finally {
        await again.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
