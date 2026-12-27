// The X of the first tab (Next 942): it closes the page and leaves an empty tab, asks first once a
// form was started, and is off, with the way on, while the agent works there or a form waits for
// Send it. The AI is the scripted stand-in and the pages come from the local server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts close-page
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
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
import {
  browserBar,
  choose,
  findTab,
  handoff,
  read,
  tabPage,
  toFill,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { cards, filling, goesTo, LOOKS, type Shown, toForm } from "./gone-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/close-page");
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const POSTS = forms.pageUrl("choice-posts-here");
const LINKS = "Orchard Lane links";
// Made-up data only (AGENTS.md, rule 8).
const NAME = "First name";
const FILL = filling(`${NAME} *`, "Rana", true);
const WORKS = { calls: [toForm, read, type(`${NAME} *`, "Rana")], waits: true };
const HOLDS = {
  calls: [read, choose("Start date", "March"), handoff("button_needs_human", "Send it yourself.")],
};

const submits = () => forms.requests.filter((request) => request.submit).length;
const strip = (page: Page, say: Say) =>
  page.getByRole("list", { name: say("browser.tabs") }).getByRole("listitem");
/** The X of the tab at `index` of the strip. */
const closeOf = (page: Page, say: Say, index = 0) =>
  strip(page, say)
    .nth(index)
    .getByRole("button", { name: say("browser.closeTab") });
const asks = (page: Page) => page.getByRole("alertdialog");

const saysYes = (page: Page, say: Say) =>
  asks(page)
    .getByRole("button", { name: say("browser.closeYes"), exact: true })
    .click();

/** Why the pane says a page stays open. */
const row = (page: Page) => page.locator("[data-part=close-trouble]");
/** The tab at `index` of the strip is the one on show. */
const untilOn = (page: Page, say: Say, index: number) =>
  shown(strip(page, say).nth(index).locator("[aria-current=true]"), { timeout: STEP_MS });

/** The same under a question, which hides the strip from every role. */
const untilShows = (page: Page, index: number) =>
  until("the tab the question is about", async () =>
    (await page.evaluate(async () => (await window.applycalm.getTabState())?.shown)) === index
      ? true
      : undefined,
  );

/** The page at `address` opens another one beside it, in a tab that then shows. */
async function opensBeside(app: RunningApp, say: Say, address: string, path: string) {
  const opened = tabPage(app, address).waitForEvent("popup", { timeout: STEP_MS });
  await tabPage(app, address).evaluate((to) => window.open(to) !== null, path);
  const popup = await opened;
  await popup.waitForLoadState("domcontentloaded", { timeout: STEP_MS });
  await untilOn(app.page, say, 1);
  return popup;
}

/** Waits until the X of the first tab gives the reason `why`, or none. */
async function untilX(page: Page, say: Say, why?: string) {
  const x = closeOf(page, say);
  const wanted = say(why ?? "browser.closeTab");
  await until(`the X that says “${wanted}”`, async () =>
    (await x.getAttribute("title")) === wanted ? true : undefined,
  );
  assert.equal(await x.getAttribute("aria-disabled"), why === undefined ? null : "true");
  return x;
}

/** The first tab is a new tab with no page, alone in the strip, and the keys are in its address. */
async function untilEmpty(page: Page, say: Say) {
  await shown(browserBar(page).getByText(say("browser.noPage"), { exact: true }), {
    timeout: STEP_MS,
  });
  assert.equal(await strip(page, say).count(), 1);
  await shown(strip(page, say).getByText(say("browser.newTab"), { exact: true }));
  assert.equal(await closeOf(page, say).count(), 0, "an empty tab has nothing to close");
  const field = page.getByRole("textbox", { name: say("browser.address") });
  assert.equal(await field.inputValue(), "");
  assert.equal(await field.evaluate((input) => input === document.activeElement), true);
}

/** An app in `look` whose first application was filled by `fills`, once its feed has `kind`. */
async function filled(
  name: string,
  [language, appearance]: Shown,
  { form, fills }: { readonly form: string; readonly fills: readonly object[] },
  kind: "filled" | "handoff",
) {
  const userData = freshFolder(`${name}-${language}`);
  writeFileSync(
    fakeHarnessFile(userData),
    JSON.stringify({ turns: turnsIn(language, form, fills) }),
  );
  const app = await startApp(userData, { language, appearance });
  const say = messagesOf(language);
  const picture = (shot: string) =>
    app.page.screenshot({ path: join(shots, `${language}-${appearance}-${shot}.png`) });
  try {
    await toFill(app.page, say, form, kind);
  } catch (error) {
    await app.close();
    throw error;
  }
  return { app, page: app.page, say, picture };
}

const nameOn = (app: RunningApp) => tabPage(app, FORM).getByLabel(NAME).first().inputValue();

/** The X is off while the agent fills, and a press on it says why until the person takes control. */
async function whileFilling(
  app: RunningApp,
  say: Say,
  picture: (shot: string) => Promise<unknown>,
) {
  const { page } = app;
  const off = await untilX(page, say, "browser.closeFilling");
  assert.equal(await row(page).count(), 0);
  await off.press("Enter");
  await shown(row(page).getByText(say("browser.closeFilling"), { exact: true }));
  await picture("agent-fills");
  assert.equal(await asks(page).count(), 0, "an X that is off asks nothing");
  assert.equal(await nameOn(app), "Rana");
  await browserBar(page)
    .getByRole("button", { name: say("browser.takeControl") })
    .click();
  await untilEnded(page, "ended: tookControl");
  await untilX(page, say);
  await shown(row(page), { state: "detached" });
}

/** The page of the ready form goes while one it opened stays, and the form is filled again. */
async function besideAnother(
  app: RunningApp,
  say: Say,
  picture: (shot: string) => Promise<unknown>,
) {
  const { page } = app;
  const card = cards(page, say);
  await untilEnded(page, "ended");
  await opensBeside(app, say, FORM, "/account");
  await closeOf(page, say).click();
  await shown(asks(page));
  await untilShows(page, 0);
  await saysYes(page, say);
  await until("the page it opened alone in the strip", async () =>
    (await strip(page, say).count()) === 1 ? true : undefined,
  );
  await shown(card.getByText(say("ready.gone"), { exact: true }), { timeout: STEP_MS });
  assert.equal(await card.getByRole("button", { name: say("ready.review") }).count(), 0);
  assert.equal(await page.getByText(say("status.ready"), { exact: true }).count(), 0);
  await card.scrollIntoViewIfNeeded();
  await picture("closed-ready");
  await card.getByRole("button", { name: say("ready.fillAgain") }).click();
  await until("the form filled again", async () =>
    (await cards(page, say).count()) === 2 ? true : undefined,
  );
  await untilOn(page, say, 0);
  assert.equal(await strip(page, say).count(), 2);
  assert.equal(await nameOn(app), "Rana");
}

for (const look of LOOKS)
  void test(
    `in ${look[0]}, the X waits for the agent, asks before a filled form goes, and the form can be filled again`,
    LIMIT,
    async () => {
      const { app, page, say, picture } = await filled(
        "close-page",
        look,
        { form: FORM, fills: [WORKS, FILL, FILL] },
        "filled",
      );
      const before = submits();
      try {
        await whileFilling(app, say, picture);
        // Cancel leaves the form as it is.
        await closeOf(page, say).click();
        await shown(asks(page).getByText(say("browser.closeTitle"), { exact: true }));
        await shown(asks(page).getByText(say("browser.closeKeeps"), { exact: true }));
        await picture("asks");
        await asks(page)
          .getByRole("button", { name: say("commands.cancel"), exact: true })
          .click();
        assert.equal(await nameOn(app), "Rana");
        await closeOf(page, say).click();
        await saysYes(page, say);
        await untilEmpty(page, say);
        assert.equal(findTab(app, FORM), undefined, "the page is still there");
        await shown(browserBar(page).getByText(say("browser.closedRefill"), { exact: true }));
        await picture("closed-early");

        // The next turn takes the empty tab for no form: it opens the form and fills it anew.
        await browserBar(page)
          .getByRole("button", { name: say("browser.handBack") })
          .click();
        await shown(cards(page, say).getByText(say("status.ready"), { exact: true }), {
          timeout: STEP_MS,
        });
        assert.equal(await nameOn(app), "Rana");
        assert.equal(await strip(page, say).count(), 1);
        await besideAnother(app, say, picture);
        assert.equal(submits(), before, "only the person sends a form");
      } finally {
        await app.close();
      }
    },
  );

for (const look of LOOKS)
  void test(
    `in ${look[0]}, the X says what to do with a form that waits for Send it, and Reload drops that form`,
    LIMIT,
    async () => {
      const { app, page, say, picture } = await filled(
        "close-held",
        look,
        { form: POSTS, fills: [HOLDS] },
        "handoff",
      );
      const before = submits();
      try {
        const site = new URL(POSTS).host;
        await shown(page.getByRole("article").filter({ hasText: say("feed.held", { site }) }), {
          timeout: STEP_MS,
        });
        await untilEnded(page, "ended");
        await (await untilX(page, say, "browser.closeHeld")).press("Enter");
        await shown(row(page).getByText(say("browser.closeHeld"), { exact: true }));
        await picture("form-held");
        await browserBar(page)
          .getByRole("button", { name: say("browser.reload") })
          .click();
        await shown(page.getByText(say("feed.heldNotSent", { site })), { timeout: STEP_MS });
        await untilX(page, say);
        await shown(row(page), { state: "detached" });
        await closeOf(page, say).click();
        // Chromium may put back what was filled in, so the reloaded form asks too.
        await saysYes(page, say);
        await untilEmpty(page, say);
        assert.equal(submits(), before);
      } finally {
        await app.close();
      }
    },
  );

/** What the person types in the form's tab at `address`. */
const typed = (app: RunningApp, address: string) => tabPage(app, address).getByLabel(NAME).first();

for (const [language, appearance] of LOOKS)
  void test(
    `in ${language}, a tab a page opened asks before a form typed there goes, and only while that form shows`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`close-second-${language}`), { language, appearance });
      const { page } = app;
      const say = messagesOf(language);
      const address = forms.pageUrl("popups");
      try {
        await goesTo(page, say, address);
        await shown(strip(page, say).getByText(LINKS), { timeout: STEP_MS });
        await opensBeside(app, say, address, "/greenhouse");
        await typed(app, FORM).click();
        await typed(app, FORM).fill("Rana");
        // From the other tab, its X shows the tab it asks about.
        await strip(page, say).first().getByRole("button").first().click();
        await untilOn(page, say, 0);
        await closeOf(page, say, 1).click();
        await shown(asks(page).getByText(say("browser.closeLoses"), { exact: true }));
        assert.equal(await asks(page).getByText(say("browser.closeKeeps")).count(), 0);
        await untilShows(page, 1);
        await page.screenshot({
          path: join(shots, `${language}-${appearance}-asks-second.png`),
        });
        // The page moves on under the question, so the question goes and the next page stays.
        await tabPage(app, FORM).evaluate(() => location.assign("/account"));
        await shown(asks(page), { state: "detached", timeout: STEP_MS });
        await shown(strip(page, say).nth(1).getByText("account"), { timeout: STEP_MS });
        // Back brings the form again, with what was typed.
        await page.getByRole("button", { name: say("browser.back") }).click();
        await until("the form again", async () => findTab(app, FORM));
        assert.equal(await typed(app, FORM).inputValue(), "Rana");
        await closeOf(page, say, 1).click();
        await shown(asks(page), { timeout: STEP_MS });
        await saysYes(page, say);
        await until("one tab in the strip", async () =>
          (await strip(page, say).count()) === 1 ? true : undefined,
        );
        assert.equal(findTab(app, FORM), undefined);
        await shown(strip(page, say).getByText(LINKS));
      } finally {
        await app.close();
      }
    },
  );

void test(
  "the question about a page that still loads stays until it is answered",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("close-slow"), { language: "en", appearance: "light" });
    const { page } = app;
    const say = messagesOf("en");
    const address = forms.pageUrl("popups");
    const slow = new URL("/slow-form", address).href;
    try {
      await goesTo(page, say, address);
      await shown(strip(page, say).getByText(LINKS), { timeout: STEP_MS });
      const tab = tabPage(app, address);
      await tab.route("**/never", () => Promise.withResolvers<void>().promise);
      await tab.route("**/slow-form", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: '<title>Slow form</title><label>Name <input /></label><img src="/never" alt="" />',
        }),
      );
      await goesTo(page, say, slow);
      await shown(strip(page, say).getByText("Slow form"), { timeout: STEP_MS });
      await tab.getByLabel("Name").click();
      await tab.getByLabel("Name").fill("Rana");
      await closeOf(page, say).click();
      await shown(asks(page), { timeout: STEP_MS });
      await untilShows(page, 0);
      assert.equal(await asks(page).count(), 1);
      await saysYes(page, say);
      await untilEmpty(page, say);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a page the person only opened closes at once, and one it opened takes its place",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("close-own"), { language: "en", appearance: "light" });
    const { page } = app;
    const say = messagesOf("en");
    const address = forms.pageUrl("popups");
    try {
      await goesTo(page, say, address);
      await shown(strip(page, say).getByText(LINKS), { timeout: STEP_MS });
      await (await untilX(page, say)).click();
      await untilEmpty(page, say);
      assert.equal(
        await page.getByRole("button", { name: say("browser.back") }).isDisabled(),
        true,
      );

      // The tab works as before.
      await goesTo(page, say, address);
      await shown(strip(page, say).getByText(LINKS), { timeout: STEP_MS });
      await opensBeside(app, say, address, "/account");
      await closeOf(page, say).click();
      await until("the page it opened alone in the strip", async () =>
        (await strip(page, say).count()) === 1 ? true : undefined,
      );
      await untilOn(page, say, 0);
      await shown(strip(page, say).getByText("account"));
      await page.screenshot({ path: join(shots, "en-light-popup-left.png") });
      await closeOf(page, say).click();
      await shown(strip(page, say).getByText(say("browser.newTab"), { exact: true }), {
        timeout: STEP_MS,
      });
      assert.equal(await strip(page, say).count(), 1);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
