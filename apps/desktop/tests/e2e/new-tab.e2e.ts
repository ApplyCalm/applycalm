// The plus after the browser's tabs (Next 890): it opens an empty tab of the person's own, which the
// agent never works in, and an empty tab offers the page that comes next. The AI is the scripted
// stand-in and the pages come from the local server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts new-tab
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { browserBar, findTab, tabPage, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { cards, filling, LOOKS } from "./gone-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import {
  address,
  appWith,
  atNewTab,
  type Looking,
  NAME,
  nameOn,
  opensOwn,
  plus,
  strip,
  types,
  untilTabs,
  WORKS,
} from "./new-tab-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

const FORM = forms.pageUrl("greenhouse");
const ACCOUNT = forms.pageUrl("account");
const NEW_WINDOW = forms.pageUrl("new-window");
const FILL = filling(`${NAME} *`, "Rana", true);
const submits = () => forms.requests.filter((request) => request.submit).length;

/** The driving mark with these very words. */
const mark = (page: Page, words: string) => browserBar(page).getByText(words, { exact: true });

/** How far down the window the middle of `target` is. */
async function middleOf(target: Locator) {
  const box = await target.boundingBox();
  assert.ok(box);
  return box.y + box.height / 2;
}

/** A tab of the person's own beside the form the agent fills, which works on there alone. */
async function besideTheAgent({ app, page, say, picture }: Looking) {
  await opensOwn(page, say, 2, 1);
  const x = strip(page, say)
    .last()
    .getByRole("button", { name: say("browser.closeTab") });
  const apart = (await middleOf(plus(page, say))) - (await middleOf(x));
  assert.ok(Math.abs(apart) <= 1, `the plus stands ${apart} px off the X beside it`);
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
  assert.equal(await nameOn(app, FORM), "Rana", "the agent's form is as it was");
  // The bar is over the person's page, so it names the tab the agent is in.
  await shown(mark(page, say("browser.agentDrivingFirst")));
  await picture("own-page");
  // Pointing is for the form's own tab, and the row says so.
  await browserBar(page)
    .getByRole("button", { name: say("point.start") })
    .click();
  const notYet = browserBar(page).getByText(say("point.notYet"));
  await shown(notYet, { timeout: STEP_MS });
  await strip(page, say).first().getByRole("button").first().click();
  await untilTabs(page, 2, 0);
  await shown(mark(page, say("browser.agentDriving")));
  assert.equal(await notYet.count(), 0, "what it says is untrue of the form's own tab");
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
  await shown(browserBar(page).getByText(say("browser.closedYourself")));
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
  assert.equal(await nameOn(app, FORM), "Rana");
  await shown(strip(page, say).nth(1).getByText("Orchard Lane account"));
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
        // An empty tab of their own opens the job, and never the form over the one filled in.
        await untilEnded(page, "ended");
        await opensOwn(page, say, 3, 2);
        const offers = browserBar(page).getByRole("button", { name: say("browser.openJob") });
        await shown(offers);
        assert.equal(
          await browserBar(page)
            .getByRole("button", { name: say("ready.openPage") })
            .count(),
          0,
        );
        await picture("own-tab");
        await offers.click();
        await shown(strip(page, say).nth(2).getByText("Orchard Lane"), { timeout: STEP_MS });
        await untilTabs(page, 3, 2);
        await strip(page, say).first().getByText("Orchard Lane").click();
        await untilTabs(page, 3, 0);
        assert.equal(await nameOn(app, FORM), "Rana", "no second load took what was filled in");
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
        await shown(browserBar(page).getByText(say("browser.typeAbove")));
        await picture("new-application");
        await send(page, say, link);
        await untilEnded(page, "ended");
        await shown(offers, { timeout: STEP_MS });
        await picture("job-page");
        await offers.click();
        await shown(strip(page, say).getByText("Careers at Orchard Lane"), { timeout: STEP_MS });
        await untilTabs(page, 1, 0);
      } finally {
        await app.close();
      }
    },
  );

/** Lets the page at `NEW_WINDOW` open a window by itself, and gives how often a press found no room. */
async function opensItself({ app, page }: Pick<Looking, "app" | "page">) {
  await tabPage(app, NEW_WINDOW).evaluate(() => void window.open("/links"));
  return page.evaluate(async () => (await window.applycalm.getTabState())?.turnedAway);
}

/**
 * With ten tabs open, a press in a page that sends its form to a new window says why nothing came, once
 * for each press. Once the person closed another tab, the same press opens it.
 */
async function pressesAgain({ app, page, say, picture }: Looking) {
  await opensOwn(page, say, 10, 9);
  await types(page, say, NEW_WINDOW, "Orchard Lane quick apply");
  const row = page
    .locator("[data-part=close-trouble]")
    .getByText(say("browser.noRoom"), { exact: true });
  assert.equal(await opensItself({ app, page }), undefined, "no press asked for this one");
  assert.equal(await row.count(), 0);
  const sends = tabPage(app, NEW_WINDOW).getByRole("button", { name: "Send in a new window" });
  const before = submits();
  await sends.click();
  await shown(row, { timeout: STEP_MS });
  await untilTabs(page, 10, 9);
  // A press counts for a few seconds only, which a picture can take.
  assert.equal(await opensItself({ app, page }), 1, "the same press is told of once");
  await picture("no-room");
  assert.equal(submits(), before, "no form left");
  await strip(page, say)
    .nth(8)
    .getByRole("button", { name: say("browser.closeTab") })
    .click();
  await shown(row, { state: "detached", timeout: STEP_MS });
  await untilTabs(page, 9, 8);
  await sends.click();
  await untilTabs(page, 10, 9);
  // The tab comes before its page has asked the site for anything.
  await until("the form at the site", async () => (submits() > before ? true : undefined));
  assert.equal(submits(), before + 1);
  assert.equal(await row.count(), 0, "there was room for this one");
}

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
        await pressesAgain(made);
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
  "a tab that opens leaves the keys where the person went since they pressed the plus",
  LIMIT,
  async () => {
    const { app, page, say } = await appWith("new-tab-keys", LOOKS[0], [{ calls: [] }]);
    try {
      const box = page.getByRole("textbox", { name: say("composer.label") });
      const first = strip(page, say).first().getByRole("button").first();
      const pressed = await plus(page, say).elementHandle();
      assert.ok(pressed);
      const staysAt = (went: Locator) =>
        went.evaluate(async (to, from) => {
          if (!(from instanceof HTMLElement)) throw new Error("The plus is no button");
          from.focus();
          from.click();
          to.focus();
          if (document.activeElement !== to) throw new Error("It takes no focus");
          // The app answers in order, so the new tab's answer came before the second of these.
          await window.applycalm.getTabState();
          await window.applycalm.getTabState();
          return document.activeElement === to;
        }, pressed);
      assert.equal(await staysAt(box), true);
      await untilTabs(page, 2, 1);
      assert.equal(await staysAt(first), true, "the button of another tab");
      await untilTabs(page, 3, 2);
      await box.focus();
      await page.keyboard.type("Hello");
      assert.equal(await box.inputValue(), "Hello");
      assert.equal(await address(page, say).inputValue(), "");
    } finally {
      await app.close();
    }
  },
);

void test(
  "the browser beside a list of jobs opens a tab, whose page turns Find jobs here on",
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
