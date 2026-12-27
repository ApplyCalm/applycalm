// The plus after the browser's tabs (Next 890): it opens an empty tab of the person's own, which the
// agent never works in, and an empty tab offers the page that comes next. The AI is the scripted
// stand-in and the pages come from the local server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts new-tab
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
  findTab,
  read,
  tabPage,
  toFill,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { cards, filling, LOOKS, toForm } from "./gone-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/new-tab");
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
const ACCOUNT = forms.pageUrl("account");
// Made-up data only (AGENTS.md, rule 8).
const NAME = "First name";
const WORKS = { calls: [toForm, read, type(`${NAME} *`, "Rana")], waits: true };
const FILL = filling(`${NAME} *`, "Rana", true);

const submits = () => forms.requests.filter((request) => request.submit).length;
const strip = (page: Page, say: Say) =>
  page.getByRole("list", { name: say("browser.tabs") }).getByRole("listitem");
const plus = (page: Page, say: Say) =>
  browserBar(page)
    .getByRole("button", { name: say("browser.newTab"), exact: true })
    .last();
const address = (page: Page, say: Say) =>
  page.getByRole("textbox", { name: say("browser.address") });
const nameOn = (app: RunningApp) => tabPage(app, FORM).getByLabel(NAME).first().inputValue();

/** Waits until the strip has `count` tabs with the one at `on` on show. */
const untilTabs = (page: Page, count: number, on: number) =>
  until(`${count} tabs, the one at ${on} on show`, async () => {
    const state = await page.evaluate(() => window.applycalm.getTabState());
    return state?.tabs.length === count && state.shown === on ? true : undefined;
  });

/** The tab on show is an empty one, with the keys in its address. */
async function atNewTab(page: Page, say: Say) {
  await shown(browserBar(page).getByText(say("browser.noPage"), { exact: true }), {
    timeout: STEP_MS,
  });
  const field = address(page, say);
  assert.equal(await field.inputValue(), "");
  await until("the keys in the address", async () =>
    (await field.evaluate((one) => one === document.activeElement)) ? true : undefined,
  );
}

/** The person opens a tab with the plus, which makes `count` with the new one at `on`. */
async function opensOwn(page: Page, say: Say, count: number, on: number) {
  await plus(page, say).click();
  await untilTabs(page, count, on);
  await atNewTab(page, say);
}

/** The person types `to` in the address of the tab on show, which then opens it. */
async function types(page: Page, say: Say, to: string, title: string) {
  await address(page, say).fill(to);
  await address(page, say).press("Enter");
  await shown(strip(page, say).getByText(title).last(), { timeout: STEP_MS });
}

/** An app in `look` on a made-up AI that does `turns`, with what its tests share. */
async function appWith(
  name: string,
  [language, appearance]: (typeof LOOKS)[number],
  turns: object[],
) {
  const userData = freshFolder(`${name}-${language}`);
  writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
  const app = await startApp(userData, { language, appearance });
  const picture = (shot: string) =>
    app.page.screenshot({ path: join(shots, `${language}-${appearance}-${shot}.png`) });
  return { app, page: app.page, say: messagesOf(language), picture };
}
type Looking = Awaited<ReturnType<typeof appWith>>;

/** A tab of the person's own beside the form the agent fills, which works on there alone. */
async function besideTheAgent({ app, page, say, picture }: Looking) {
  await opensOwn(page, say, 2, 1);
  // The form waits for the agent, so the tab offers the job's page alone.
  await shown(browserBar(page).getByRole("button", { name: say("browser.openJob") }));
  assert.equal(
    await browserBar(page)
      .getByRole("button", { name: say("ready.openPage") })
      .count(),
    0,
  );
  await picture("beside-agent");
  await types(page, say, ACCOUNT, "Orchard Lane account");
  assert.equal(tabPage(app, ACCOUNT).url(), ACCOUNT);
  assert.equal(await nameOn(app), "Rana", "the agent's form is as it was");
  await shown(browserBar(page).getByText(say("browser.agentDriving")));
  // Pointing is for the form's own tab, and the row says so.
  await browserBar(page)
    .getByRole("button", { name: say("point.start") })
    .click();
  await shown(browserBar(page).getByText(say("point.notYet")), { timeout: STEP_MS });
}

/** Hand back from that tab has the agent work in the first one, which then shows. */
async function handsBack({ app, page, say, picture }: Looking) {
  await browserBar(page)
    .getByRole("button", { name: say("browser.takeControl") })
    .click();
  await untilEnded(page, "ended: tookControl");
  await strip(page, say)
    .first()
    .getByRole("button", { name: say("browser.closeTab") })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: say("browser.closeYes"), exact: true })
    .click();
  // The tab of the person's own takes the place of the one that closed. They open the next page.
  await untilTabs(page, 2, 1);
  await strip(page, say)
    .first()
    .getByRole("button", { name: say("browser.closeTab") })
    .click();
  await untilTabs(page, 1, 0);
  await shown(browserBar(page).getByText(say("browser.closedRefill")), { timeout: STEP_MS });
  await shown(browserBar(page).getByRole("button", { name: say("ready.openPage") }));
  await picture("no-page");
  await opensOwn(page, say, 2, 1);
  await types(page, say, ACCOUNT, "Orchard Lane account");
  await browserBar(page)
    .getByRole("button", { name: say("browser.handBack") })
    .click();
  await shown(cards(page, say).getByText(say("status.ready"), { exact: true }), {
    timeout: STEP_MS,
  });
  await untilTabs(page, 2, 0);
  assert.equal(await nameOn(app), "Rana");
  assert.equal(tabPage(app, ACCOUNT).url(), ACCOUNT, "the person's own page is where it was");
}

for (const look of LOOKS)
  void test(
    `in ${look[0]}, a tab of the person's own stands beside the agent's, which keeps the first one`,
    LIMIT,
    async () => {
      const made = await appWith("new-tab", look, turnsIn(look[0], FORM, [WORKS, FILL]));
      const { app, page, say, picture } = made;
      const before = submits();
      try {
        await toFill(page, say, FORM);
        await besideTheAgent(made);
        await handsBack(made);
        // From an empty tab the form's button leads to the form, which is open.
        await untilEnded(page, "ended");
        await opensOwn(page, say, 3, 2);
        await picture("own-tab");
        await browserBar(page)
          .getByRole("button", { name: say("ready.openPage") })
          .click();
        await untilTabs(page, 3, 0);
        assert.equal(await nameOn(app), "Rana", "no second load took what was filled in");
        assert.equal(submits(), before);
      } finally {
        await app.close();
      }
    },
  );

for (const look of LOOKS)
  void test(
    `in ${look[0]}, an application with no page open offers its job's page, and a new one offers none`,
    LIMIT,
    async () => {
      const link = forms.pageUrl("employer");
      const made = await appWith("new-tab-job", look, [{ calls: [] }]);
      const { app, page, say, picture } = made;
      const offers = browserBar(page).getByRole("button", { name: say("browser.openJob") });
      try {
        await shown(browserBar(page).getByText(say("browser.noPage"), { exact: true }));
        assert.equal(await offers.count(), 0, "with no job yet there is nothing to open");
        await send(page, say, link);
        await untilEnded(page, "ended");
        await shown(offers, { timeout: STEP_MS });
        await picture("job-page");
        await offers.click();
        await shown(strip(page, say).getByText("Careers at Orchard Lane"), { timeout: STEP_MS });
        assert.equal(tabPage(app, link).url(), link);
        await untilTabs(page, 1, 0);
      } finally {
        await app.close();
      }
    },
  );

/** Fills the browser of a new application with tabs, until the plus says that no more fit. */
async function untilFull({ page, say, picture }: Looking) {
  for (let count = 3; count <= 10; count += 1) {
    await opensOwn(page, say, count, count - 1);
  }
  const full = say("browser.tabsFull");
  await until("the plus that says why", async () =>
    (await plus(page, say).getAttribute("title")) === full ? true : undefined,
  );
  assert.equal(await plus(page, say).getAttribute("aria-disabled"), "true");
  const row = page.locator("[data-part=close-trouble]").getByText(full, { exact: true });
  await plus(page, say).press("Enter");
  await shown(row, { timeout: STEP_MS });
  await untilTabs(page, 10, 9);
  await picture("full");
  await strip(page, say)
    .last()
    .getByRole("button", { name: say("browser.closeTab") })
    .click();
  await shown(row, { state: "detached", timeout: STEP_MS });
  // The one beside it shows, as in a browser.
  await untilTabs(page, 9, 8);
  assert.equal(await plus(page, say).getAttribute("aria-disabled"), null);
}

for (const look of LOOKS)
  void test(
    `in ${look[0]}, the plus and its key open tabs with the same sign-ins on a new application, and say when no more fit`,
    LIMIT,
    async () => {
      const made = await appWith("new-tab-new", look, [{ calls: [] }]);
      const { app, page, say } = made;
      try {
        await types(page, say, forms.pageUrl("sign-in"), "Signed in to Orchard Lane");
        // The key works from the message box, and what was typed there stays.
        const box = page.getByRole("textbox", { name: say("composer.label") });
        await box.fill("Orchard Lane");
        await page.keyboard.press("ControlOrMeta+t");
        await untilTabs(page, 2, 1);
        await atNewTab(page, say);
        assert.equal(await box.inputValue(), "Orchard Lane");
        await types(page, say, ACCOUNT, "Orchard Lane account");
        assert.equal(await tabPage(app, ACCOUNT).locator("#state").textContent(), "Signed in");
        // Words typed for one tab's address stay out of the next one's.
        await address(page, say).fill("half an address");
        await untilFull(made);
        assert.equal(await address(page, say).inputValue(), "");
      } finally {
        await app.close();
      }
    },
  );

void test(
  "a form typed in a tab of the person's own stays while another application works",
  LIMIT,
  async () => {
    const other = forms.pageUrl("person-sends");
    const second = `${forms.pageUrl("employer")}?job=2`;
    const made = await appWith("new-tab-kept", LOOKS[0], [
      { calls: [] },
      { calls: firstTurnCalls(other) },
    ]);
    const { app, page, say } = made;
    try {
      await send(page, say, forms.pageUrl("employer"));
      await untilEnded(page, "ended");
      const first = shownId(page);
      await opensOwn(page, say, 2, 1);
      await types(page, say, FORM, "Job Application for Support Engineer at Orchard Lane");
      const field = tabPage(app, FORM).getByLabel(NAME).first();
      await field.click();
      await field.fill("Rana, by hand");
      // Find jobs here and Save this job are for the page on show, also in this tab.
      assert.equal(
        await page.getByRole("button", { name: say("browser.saveJob") }).isEnabled(),
        true,
      );
      await page.evaluate(() => {
        location.hash = "#workspace/new";
      });
      await send(page, say, second);
      await siteCard(page, say, other);
      assert.equal(await field.inputValue(), "Rana, by hand");
      assert.notEqual(findTab(app, second), undefined, "the other one works in a tab of its own");
      await page.evaluate((id) => {
        location.hash = `#workspace/${id}`;
      }, first);
      await untilTabs(page, 2, 1);
      assert.equal(await field.inputValue(), "Rana, by hand");
      await strip(page, say)
        .nth(1)
        .getByRole("button", { name: say("browser.closeTab") })
        .click();
      await shown(
        page.getByRole("alertdialog").getByText(say("browser.closeTitle"), { exact: true }),
      );
    } finally {
      await app.close();
    }
  },
);

void test(
  "the browser beside a list of jobs opens a tab, whose page the list can be read from",
  LIMIT,
  async () => {
    const { app, page, say } = await appWith("new-tab-find", LOOKS[0], [{ calls: [] }]);
    try {
      await page.evaluate(() => {
        location.hash = "#find/new";
      });
      await opensOwn(page, say, 2, 1);
      const here = browserBar(page).locator("[data-part=find-here]");
      assert.equal(await here.isDisabled(), true, "an empty tab lists no jobs");
      await types(page, say, forms.pageUrl("employer"), "Careers at Orchard Lane");
      await until("Find jobs here", async () => ((await here.isEnabled()) ? true : undefined));
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
