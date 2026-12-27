// A tab the person opened with the plus is none of the agent's (Next 890): it holds up no turn, closes
// while the agent works, shows what its links open and stays behind when the tabs pass to another
// application. The AI is the scripted stand-in and the pages come from the local server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts own-tab
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { browserBar, findTab, tabPage, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { LOOKS } from "./gone-steps.ts";
import { firstTurnCalls, heard, send, shownId, siteCard } from "./job-steps.ts";
import {
  address,
  appWith,
  nameOn,
  opensOwn,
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

/** What the agent's read of a page gave it, once it had one. */
const reads = (userData: string) =>
  until("a read of the page", () => heard(userData, "ac_browser_snapshot").at(0));

for (const old of [false, true])
  void test(
    `an empty tab of the person's own holds up no turn of ${old ? "an application" : "a new application"} that first reads a page`,
    LIMIT,
    async () => {
      const link = forms.pageUrl("employer");
      const goes = { calls: firstTurnCalls(FORM) };
      const made = await appWith(
        `new-tab-first-${String(old)}`,
        LOOKS[0],
        old ? [{ calls: [] }, goes] : [goes],
      );
      const { app, page, say, userData } = made;
      try {
        // The agent has read nothing yet, so it knows no tab as this one opens.
        if (old) {
          await send(page, say, link);
          await untilEnded(page, "ended");
        }
        await opensOwn(page, say, 2, 1);
        await send(page, say, old ? "Go on, please." : link);
        await siteCard(page, say, FORM);
        assert.match(JSON.stringify(await reads(userData)), /Orchard Lane/);
      } finally {
        await app.close();
      }
    },
  );

void test("the X of a tab of the person's own works while the agent does", LIMIT, async () => {
  const made = await appWith("new-tab-x", LOOKS[0], turnsIn("en", FORM, [WORKS]));
  const { app, page, say } = made;
  try {
    await toFill(page, say, FORM);
    await opensOwn(page, say, 2, 1);
    await types(page, say, ACCOUNT, "Orchard Lane account");
    await strip(page, say)
      .nth(1)
      .getByRole("button", { name: say("browser.closeTab") })
      .click();
    await untilTabs(page, 1, 0);
    await shown(browserBar(page).getByText(say("browser.agentDriving")));
    assert.equal(await nameOn(app, FORM), "Rana");
  } finally {
    await app.close();
  }
});

void test(
  "a link in a tab of the person's own opens on show while the agent works, and its close leads back there",
  LIMIT,
  async () => {
    const made = await appWith("new-tab-link", LOOKS[0], turnsIn("en", FORM, [WORKS]));
    const { app, page, say } = made;
    const links = forms.pageUrl("popups");
    try {
      await toFill(page, say, FORM);
      await opensOwn(page, say, 2, 1);
      await types(page, say, links, "Orchard Lane links");
      await opensOwn(page, say, 3, 2);
      await strip(page, say).nth(1).getByText("Orchard Lane links").click();
      await untilTabs(page, 3, 1);
      await tabPage(app, links).getByRole("link", { name: "The job in a new tab" }).click();
      await untilTabs(page, 4, 3);
      await strip(page, say)
        .nth(3)
        .getByRole("button", { name: say("browser.closeTab") })
        .click();
      await untilTabs(page, 3, 1);
      await shown(browserBar(page).getByText(say("browser.agentDriving")));
    } finally {
      await app.close();
    }
  },
);

void test(
  "tabs that pass to another application leave its empty tab behind, and the plus works there at once",
  LIMIT,
  async () => {
    const link = forms.pageUrl("employer");
    const made = await appWith("new-tab-passes", LOOKS[0], [
      { calls: firstTurnCalls(FORM).slice(0, 2) },
      { calls: [] },
    ]);
    const { app, page, say } = made;
    try {
      await send(page, say, link);
      await untilEnded(page, "ended");
      const first = shownId(page);
      await opensOwn(page, say, 2, 1);
      await page.evaluate(() => {
        location.hash = "#workspace/new";
      });
      await send(page, say, `${link}?job=2`);
      await until("the other application", () => (shownId(page) === first ? undefined : true));
      await untilEnded(page, "ended");
      // Its turn opened no page, so the first tab still has the page of the one before.
      assert.equal(await page.evaluate(() => window.applycalm.getTabState()), undefined);
      await opensOwn(page, say, 2, 1);
      assert.equal(findTab(app, link), undefined, "that page made way");
      assert.equal(await strip(page, say).count(), 1);
    } finally {
      await app.close();
    }
  },
);

void test(
  "an address half typed before any page opened stays out of the tab the plus opens",
  LIMIT,
  async () => {
    const { app, page, say } = await appWith("new-tab-draft", LOOKS[0], [{ calls: [] }]);
    try {
      await address(page, say).fill("half an address");
      await opensOwn(page, say, 2, 1);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a job's link that leads to no public site opens in no tab, and says why",
  LIMIT,
  async () => {
    const { app, page, say, picture } = await appWith("new-tab-private", LOOKS[0], [{ calls: [] }]);
    try {
      // An address of a private network, which the app refuses before anything asks for it.
      await send(page, say, "http://10.20.30.40/jobs/1");
      await untilEnded(page, "ended");
      const opens = browserBar(page).getByRole("button", { name: say("browser.openJob") });
      await opens.click();
      const why = browserBar(page).getByText(say("browser.jobNotPublic"), { exact: true });
      await shown(why, { timeout: STEP_MS });
      const [button, words] = [await opens.boundingBox(), await why.boundingBox()];
      assert.ok(
        button && words && words.y >= button.y + button.height,
        "it stands under the button",
      );
      await picture("not-public");
      // What it said stays with that tab.
      await opensOwn(page, say, 2, 1);
      assert.equal(await browserBar(page).getByText(say("browser.jobNotPublic")).count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
