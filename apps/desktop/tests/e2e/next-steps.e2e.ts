// A message that names a next step has the button for it, as the owner asked on 2026-12-27: the
// site card opens the page it asks about in a tab of its own, and a run that found no CV leads to
// the page that adds one. The AI is the scripted stand-in and the pages come from the local server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts next-steps
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { tabPage, tabsAt } from "./fill-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = fileURLToPath(new URL("../../dist/e2e/next-steps", import.meta.url));
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const tabs = (page: Page, say: Say) =>
  page.getByRole("list", { name: say("browser.tabs") }).getByRole("listitem");

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} and ${appearance}, the site card opens its page, and no CV leads to adding one`,
    LIMIT,
    async () => {
      const name = `${language}-${appearance}`;
      const folder = freshFolder(`next-steps-${name}`);
      writeFileSync(fakeHarnessFile(folder), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
      const app = await startApp(folder, { language, appearance });
      const { page } = app;
      const say = messagesOf(language);
      try {
        await send(page, say, LINK);
        const card = await siteCard(page, say, FORM);
        assert.equal(tabsAt(page, FORM), 0);
        const open = card.getByRole("button", { name: say("site.open"), exact: true });
        await shown(open);
        await page.screenshot({ path: join(shots, `${name}-card.png`) });
        await open.click();
        await shown(tabs(page, say).nth(1), { timeout: STEP_MS });
        await shown(tabs(page, say).nth(1).getByText("Job Application"), { timeout: STEP_MS });
        // A second press shows the tab that is open, also once its site gave it another address, and
        // the card still waits for the answer.
        await tabPage(app, FORM).evaluate(() => {
          history.replaceState(null, "", "/greenhouse?from=site");
        });
        const [first, second] = [tabs(page, say).nth(0), tabs(page, say).nth(1)];
        await first.getByRole("button").first().click();
        await shown(first.locator("[aria-current]"), { timeout: STEP_MS });
        await open.click();
        await shown(second.locator("[aria-current]"), { timeout: STEP_MS });
        await shown(card.getByRole("button", { name: say("site.confirm") }));
        await page.screenshot({ path: join(shots, `${name}-opened.png`) });
        assert.equal(await tabs(page, say).count(), 2);
        assert.equal(await card.getByRole("alert").count(), 0);
        await card.getByRole("button", { name: say("site.confirm") }).click();
        await shown(page.getByText(say("run.ended.noCv")), { timeout: STEP_MS });
        const add = page.locator("[data-part=run-fixes]").getByRole("link");
        assert.deepEqual(await add.allTextContents(), [say("cvs.add")]);
        await add.scrollIntoViewIfNeeded();
        await page.screenshot({ path: join(shots, `${name}-no-cv.png`) });
        await add.click();
        await shown(page.getByRole("button", { name: say("import.choose") }), { timeout: STEP_MS });
        assert.match(page.url(), /#cv\/import$/);
      } finally {
        await app.close();
      }
    },
  );

void test(
  "after a restart, a second press shows the opened page and no blank tab",
  LIMIT,
  async () => {
    const folder = freshFolder("next-steps-restart");
    writeFileSync(fakeHarnessFile(folder), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
    const say = messagesOf("en");
    const settings = { language: "en", appearance: "light" } as const;
    const before = await startApp(folder, settings);
    let at: string;
    try {
      await send(before.page, say, LINK);
      await siteCard(before.page, say, FORM);
      at = new URL(before.page.url()).hash;
    } finally {
      await before.close();
    }
    const { page, close } = await startApp(folder, settings);
    try {
      await page.goto(`applycalm://app/index.html${at}`);
      const card = await siteCard(page, say, FORM);
      const open = card.getByRole("button", { name: say("site.open"), exact: true });
      const onShow = tabs(page, say).locator("[aria-current]");
      await open.click();
      await shown(onShow.getByText("Job Application"), { timeout: STEP_MS });
      const first = tabs(page, say).nth(0);
      await first.getByRole("button").first().click();
      await shown(first.locator("[aria-current]"), { timeout: STEP_MS });
      await open.click();
      await shown(onShow.getByText("Job Application"), { timeout: STEP_MS });
    } finally {
      await close();
    }
  },
);

for (const [what, name, linked, nth] of [
  ["the opened page", "own-send", false, 1],
  ["the page that was open already", "own-send-there", true, 0],
] as const)
  void test(
    `an application the person sends on ${what} moves to Applied by itself`,
    LIMIT,
    async () => {
      const form = `${forms.pageUrl("person-sends")}#script=/sent/json`;
      const folder = freshFolder(`next-steps-${name}`);
      writeFileSync(fakeHarnessFile(folder), `${JSON.stringify(firstTurnCalls(form))}\n`);
      const app = await startApp(folder, { language: "en", appearance: "light" });
      const { page } = app;
      const say = messagesOf("en");
      try {
        await send(page, say, linked ? form : LINK);
        const card = await siteCard(page, say, form);
        await card.getByRole("button", { name: say("site.open"), exact: true }).click();
        await shown(tabs(page, say).nth(nth).locator("[aria-current]"), { timeout: STEP_MS });
        await shown(tabs(page, say).nth(nth).getByText("Field engineer"), { timeout: STEP_MS });
        const opened = tabPage(app, form);
        await opened.getByRole("textbox", { name: "Full name" }).fill("Rana Example");
        await opened.getByRole("button", { name: "Submit application" }).click();
        const site = new URL(form).host;
        const line = page.locator('[data-part="sent-form"]');
        await shown(line.getByText(say("feed.applied", { site })), { timeout: STEP_MS });
        const [only] = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(only?.status, "applied");
        // Nothing asks whose site it is any more, so no yes fills the same form again.
        assert.equal(await card.getByRole("button", { name: say("site.confirm") }).count(), 0);
        await page.screenshot({ path: join(shots, `en-light-${name}.png`) });
      } finally {
        await app.close();
      }
    },
  );

void test(
  "what the person typed on the opened page is there when they come back",
  LIMIT,
  async () => {
    const form = `${forms.pageUrl("person-sends")}#script=/sent/json`;
    const folder = freshFolder("next-steps-comes-back");
    writeFileSync(fakeHarnessFile(folder), `${JSON.stringify(firstTurnCalls(form))}\n`);
    const app = await startApp(folder, { language: "en", appearance: "light" });
    const { page } = app;
    const say = messagesOf("en");
    const goes = (hash: string) =>
      page.evaluate((to) => {
        location.hash = to;
      }, hash);
    const named = () => tabPage(app, form).getByRole("textbox", { name: "Full name" });
    try {
      await send(page, say, LINK);
      const card = await siteCard(page, say, form);
      const first = `#workspace/${shownId(page)}`;
      await card.getByRole("button", { name: say("site.open"), exact: true }).click();
      await shown(tabs(page, say).nth(1).getByText("Field engineer"), { timeout: STEP_MS });
      await named().fill("Rana Example");
      await goes("#profile");
      await shown(page.locator("[aria-current=page]").getByText(say("frame.profile")));
      // Another application's turn works meanwhile, in tabs of its own.
      await goes("#workspace");
      await send(page, say, FORM);
      await siteCard(page, say, form);
      assert.notEqual(`#workspace/${shownId(page)}`, first);
      assert.equal(await tabs(page, say).getByText("Field engineer").count(), 0);
      await goes(first);
      await shown(tabs(page, say).nth(1).locator("[aria-current]"), { timeout: STEP_MS });
      assert.equal(await named().inputValue(), "Rana Example");
      await tabPage(app, form).getByRole("button", { name: "Submit application" }).click();
      const line = page.locator('[data-part="sent-form"]');
      const site = new URL(form).host;
      await shown(line.getByText(say("feed.applied", { site })), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
