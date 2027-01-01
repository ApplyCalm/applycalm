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
  type RunningApp,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { browserBar, tabPage, tabsAt } from "./fill-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { FEW_PAGES } from "./line-steps.ts";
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
        const ways = page.locator("[data-part=run-fixes]").getByRole("link");
        assert.deepEqual(await ways.allTextContents(), [say("cvs.add"), say("cvBuild.build")]);
        const add = ways.first();
        await add.scrollIntoViewIfNeeded();
        await page.screenshot({ path: join(shots, `${name}-no-cv.png`) });
        await add.click();
        await shown(page.getByRole("button", { name: say("import.choose") }), { timeout: STEP_MS });
        assert.match(page.url(), /#cv\/import\/1$/);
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
      assert.equal(await tabs(page, say).count(), 2);
      const first = tabs(page, say).nth(0);
      await first.getByRole("button").first().click();
      await shown(first.locator("[aria-current]"), { timeout: STEP_MS });
      await open.click();
      await shown(onShow.getByText("Job Application"), { timeout: STEP_MS });
      assert.equal(await tabs(page, say).count(), 2);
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

/** Moves the app to a page of its own. */
const goesIn = (page: Page) => (hash: string) =>
  page.evaluate((to) => {
    location.hash = to;
  }, hash);

/** Waits until the agent asked about the site of `application`, whatever page the app shows. */
async function asks(page: Page, application: string) {
  const asked = () =>
    page.evaluate(async (id) => {
      const { runs } = await window.applycalm.getJob(id);
      return runs.some(({ events }) => events.some(({ kind }) => kind === "site"));
    }, application);
  const until = Date.now() + STEP_MS;
  while (!(await asked())) {
    assert.ok(Date.now() < until, "the agent asks about the site");
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
}

/** Types a name on the opened page as a person does, by a click and keys. */
async function types(app: RunningApp, form: string) {
  const named = tabPage(app, form).getByRole("textbox", { name: "Full name" });
  await named.click();
  await named.pressSequentially("Rana Example");
}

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
    const goes = goesIn(page);
    const named = () => tabPage(app, form).getByRole("textbox", { name: "Full name" });
    try {
      await send(page, say, LINK);
      const card = await siteCard(page, say, form);
      const first = `#workspace/${shownId(page)}`;
      await card.getByRole("button", { name: say("site.open"), exact: true }).click();
      await shown(tabs(page, say).nth(1).getByText("Field engineer"), { timeout: STEP_MS });
      await types(app, form);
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

void test("an opened page is never left among another application's tabs", LIMIT, async () => {
  const form = `${forms.pageUrl("person-sends")}#script=/sent/json`;
  const folder = freshFolder("next-steps-leaves-none");
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify(firstTurnCalls(form))}\n`);
  const app = await startApp(folder, { language: "en", appearance: "light" });
  const { page } = app;
  const say = messagesOf("en");
  try {
    await send(page, say, LINK);
    const card = await siteCard(page, say, form);
    const application = shownId(page);
    await card.getByRole("button", { name: say("site.open"), exact: true }).click();
    await shown(tabs(page, say).nth(1).getByText("Field engineer"), { timeout: STEP_MS });
    await types(app, form);
    await goesIn(page)("#profile");
    // Marked and started from elsewhere, as on a phone, while its page is out of sight.
    await page.evaluate(
      (id) => window.applycalm.moveApplication({ application: id, status: "applied" }),
      application,
    );
    const next = await page.evaluate(
      (link) => window.applycalm.startJob(link, { provider: "codex", model: null }),
      FORM,
    );
    assert.ok(next.kind === "started");
    await asks(page, next.application);
    await goesIn(page)(`#workspace/${next.application}`);
    await siteCard(page, say, form);
    await shown(tabs(page, say).first().getByText("Job Application"), { timeout: STEP_MS });
    assert.equal(await tabs(page, say).count(), 1);
    // For a minute the page stays with the application it was opened for (ARCHITECTURE §4.1).
    await goesIn(page)(`#workspace/${application}`);
    await shown(tabs(page, say).nth(1).getByText("Field engineer"), { timeout: STEP_MS });
    assert.deepEqual([await tabs(page, say).count(), tabsAt(page, form)], [2, 1]);
  } finally {
    await app.close();
  }
});

void test(
  "an address typed on New application never opens in a page that closes",
  LIMIT,
  async () => {
    const form = `${forms.pageUrl("person-sends")}#script=/sent/json`;
    const folder = freshFolder("next-steps-archived");
    writeFileSync(fakeHarnessFile(folder), `${JSON.stringify(firstTurnCalls(form))}\n`);
    const say = messagesOf("en");
    const settings = { language: "en", appearance: "light" } as const;
    const before = await startApp(folder, settings);
    let application: string;
    try {
      await send(before.page, say, LINK);
      await siteCard(before.page, say, form);
      application = shownId(before.page);
    } finally {
      await before.close();
    }
    // After the restart the first tab is empty, so its tabs are nobody's once it left work.
    const app = await startApp(folder, settings);
    const { page } = app;
    try {
      await page.goto(`applycalm://app/index.html#workspace/${application}`);
      const card = await siteCard(page, say, form);
      await card.getByRole("button", { name: say("site.open"), exact: true }).click();
      await shown(tabs(page, say).nth(1).getByText("Field engineer"), { timeout: STEP_MS });
      await types(app, form);
      await goesIn(page)("#workspace");
      await page.evaluate(
        (id) => window.applycalm.moveApplication({ application: id, status: "archived" }),
        application,
      );
      const address = browserBar(page).getByRole("textbox", { name: say("browser.address") });
      await address.fill(FORM);
      await address.press("Enter");
      const onShow = tabs(page, say).locator("[aria-current]");
      await shown(onShow.getByText("Job Application"), { timeout: STEP_MS });
      assert.equal(tabsAt(page, FORM), 1);
      // The archived application's page may still be open out of sight, as Undo can bring it back for
      // a minute (ARCHITECTURE §4.5). line-after-close covers its close.
      assert.equal(await tabs(page, say).count(), 1);
      assert.equal(await tabs(page, say).getByText("Field engineer").count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("deleting an application closes the page opened from its card", LIMIT, async () => {
  const form = `${forms.pageUrl("person-sends")}#script=/sent/json`;
  const folder = freshFolder("next-steps-deletes");
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify(firstTurnCalls(form))}\n`);
  const app = await startApp(folder, { language: "en", appearance: "light" });
  const { page } = app;
  const say = messagesOf("en");
  try {
    await send(page, say, LINK);
    const card = await siteCard(page, say, form);
    const application = shownId(page);
    await card.getByRole("button", { name: say("site.open"), exact: true }).click();
    await shown(tabs(page, say).nth(1).getByText("Field engineer"), { timeout: STEP_MS });
    await types(app, form);
    // The site shows its next step under an address that no card and no job link has.
    const later = `${form}&step=2`;
    await tabPage(app, form).evaluate((to) => history.pushState({}, "", to), later);
    await goesIn(page)("#profile");
    assert.equal(tabsAt(page, later), 1);
    await page.evaluate((id) => window.applycalm.deleteApplication(id), application);
    // The page goes a moment after the app told it to close.
    const until = Date.now() + STEP_MS;
    while (tabsAt(page, later) !== 0) {
      assert.ok(Date.now() < until, "the opened page closes with its application");
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
  } finally {
    await app.close();
  }
});

void test("closing an opened page lets the next application start", LIMIT, async () => {
  const form = `${forms.pageUrl("person-sends")}#script=/sent/json`;
  const folder = freshFolder("next-steps-makes-room");
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify(firstTurnCalls(form))}\n`);
  const app = await startApp(folder, { language: "en", appearance: "light" }, FEW_PAGES);
  const { page } = app;
  const say = messagesOf("en");
  const starts = async (nth: number) => {
    await goesIn(page)("#workspace");
    await send(page, say, `${LINK}?job=${nth}`);
  };
  try {
    // One for each set of tabs the app keeps on such a computer, and one for a turn at work.
    for (const nth of [1, 2, 3, 4, 5, 6]) {
      await starts(nth);
      const card = await siteCard(page, say, form);
      await card.getByRole("button", { name: say("site.open"), exact: true }).click();
      await shown(tabs(page, say).nth(1).getByText("Field engineer"), { timeout: STEP_MS });
      const field = page
        .context()
        .browser()
        ?.contexts()
        .flatMap((context) => context.pages())
        .findLast((one) => one.url() === form);
      await field?.getByRole("textbox", { name: "Full name" }).click();
    }
    const sixth = `#workspace/${shownId(page)}`;
    await starts(7);
    await shown(page.locator("[data-part=waits-in-line]"), { timeout: STEP_MS });
    const seventh = shownId(page);
    await goesIn(page)(sixth);
    await shown(tabs(page, say).nth(1).getByText("Field engineer"), { timeout: STEP_MS });
    await tabs(page, say)
      .nth(1)
      .getByRole("button", { name: say("browser.closeTab") })
      .click();
    // The person clicked in that form, and a page they used asks before it closes.
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: say("browser.closeYes"), exact: true })
      .click();
    await asks(page, seventh);
  } finally {
    await app.close();
  }
});
for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} and ${appearance}, a turn that ends with words alone says so, and Continue goes on`,
    LIMIT,
    async () => {
      const name = `${language}-${appearance}`;
      const folder = freshFolder(`next-steps-quiet-${name}`);
      const [open, ...rest] = firstTurnCalls(FORM);
      const turns = [{ calls: [open] }, { calls: rest }];
      writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns }));
      const app = await startApp(folder, { language, appearance });
      const { page } = app;
      const say = messagesOf(language);
      try {
        await send(page, say, LINK);
        await shown(page.getByText(say("run.ended.askedNothing"), { exact: true }), {
          timeout: STEP_MS,
        });
        const goOn = page.getByRole("button", { name: say("run.continue"), exact: true });
        await shown(goOn);
        const header = page.locator("[data-part=agent] header");
        await shown(header.getByText(say("status.needsYou"), { exact: true }));
        await page.screenshot({ path: join(shots, `${name}-asked-nothing.png`) });
        await goOn.click();
        await siteCard(page, say, FORM);
        // The card is what waits now, so the line under the first turn is gone.
        assert.equal(await page.getByText(say("run.ended.askedNothing")).count(), 0);
        assert.equal(await goOn.count(), 0);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
