// A tab the person opened with the plus is none of the agent's (Next 890): it holds up no turn,
// closes while the agent works, shows what its links open and stays behind when the tabs pass to
// another application. The AI is the scripted stand-in and the pages come from the local server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts own-tab
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { FOUND } from "./close-words.ts";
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
import { LOOKS, toForm } from "./gone-steps.ts";
import { firstTurnCalls, heard, send, shownId, siteCard } from "./job-steps.ts";
import {
  address,
  appWith,
  NAME,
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

/** A second turn that fills in the form anew, with another name than the first one's. */
const AGAIN = { calls: [toForm, read, type(`${NAME} *`, "Samira")], waits: true };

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
    // The middle button does the same, and is refused where the X is.
    await opensOwn(page, say, 2, 1);
    await types(page, say, ACCOUNT, "Orchard Lane account");
    await strip(page, say).nth(1).click({ button: "middle" });
    await untilTabs(page, 1, 0);
    await strip(page, say).first().click({ button: "middle" });
    await shown(browserBar(page).getByText(say("browser.closeFilling")), { timeout: STEP_MS });
    await shown(browserBar(page).getByText(say("browser.agentDriving"), { exact: true }));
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
      await shown(browserBar(page).getByText(say("browser.agentDrivingFirst")));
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

void test(
  "a form a page sends by itself in a tab of the person's own waits for Send it while the agent works on",
  LIMIT,
  async () => {
    const { app, page, say } = await appWith(
      "new-tab-held",
      LOOKS[0],
      turnsIn("en", FORM, [WORKS]),
    );
    const sends = forms.pageUrl("choice-posts-here");
    const sent = () => forms.requests.filter((request) => request.submit).length;
    const before = sent();
    const works = () => shown(browserBar(page).getByText(say("browser.agentDrivingFirst")));
    try {
      await toFill(page, say, FORM);
      await opensOwn(page, say, 2, 1);
      await types(page, say, sends, "Orchard Lane start date");
      await tabPage(app, sends).getByLabel("Start date").selectOption("March");
      const site = new URL(sends).host;
      const card = page.getByRole("article").filter({ hasText: say("feed.held", { site }) });
      await shown(card, { timeout: STEP_MS });
      await works();
      assert.equal(sent(), before);
      await card.getByRole("button", { name: say("feed.sendIt"), exact: true }).click();
      await until("the form at its site", () => (sent() === before + 1 ? true : undefined));
      await shown(card, { state: "detached", timeout: STEP_MS });
      await works();
      assert.equal(await nameOn(app, FORM), "Rana");
    } finally {
      await app.close();
    }
  },
);

void test(
  "an address the person sends while the job's link is looked up stays",
  LIMIT,
  async () => {
    const start = { main: join(import.meta.dirname, "lookup-main.ts") };
    const { app, page, say, picture } = await appWith(
      "new-tab-away",
      LOOKS[0],
      [{ calls: [] }],
      start,
    );
    try {
      await send(page, say, "http://orchard-lane.example/jobs/1");
      await untilEnded(page, "ended");
      await opensOwn(page, say, 2, 1);
      await browserBar(page)
        .getByRole("button", { name: say("browser.openJob") })
        .click();
      await shown(browserBar(page).getByRole("button", { name: say("ready.opening") }));
      await picture("opening");
      // Its page is still on the way as the lookup ends, so no tab has shown it yet.
      await page.evaluate(
        async ([to, said]) => {
          const opened = window.applycalm.openPage(to);
          console.info(said);
          await opened;
        },
        [ACCOUNT, FOUND] as const,
      );
      await shown(strip(page, say).nth(1).getByText("Orchard Lane account"), { timeout: STEP_MS });
      const state = await page.evaluate(() => window.applycalm.getTabState());
      assert.deepEqual([state?.address, state?.failed], [ACCOUNT, undefined]);
    } finally {
      await app.close();
    }
  },
);

void test(
  "Hand back of an application that is not on show leaves the agent's tab on show there",
  LIMIT,
  async () => {
    const { app, page, say } = await appWith(
      "new-tab-elsewhere",
      LOOKS[0],
      turnsIn("en", FORM, [WORKS, AGAIN]),
    );
    try {
      await toFill(page, say, FORM);
      await browserBar(page)
        .getByRole("button", { name: say("browser.takeControl") })
        .click();
      await untilEnded(page, "ended: tookControl");
      const id = shownId(page);
      await opensOwn(page, say, 2, 1);
      await types(page, say, ACCOUNT, "Orchard Lane account");
      const goes = (to: string) =>
        page.evaluate((one) => {
          location.hash = `#workspace/${one}`;
        }, to);
      await goes("new");
      await until("the new application", () => (shownId(page) === id ? undefined : true));
      // The person gives it from their phone, which calls the same.
      await page.evaluate((one) => window.applycalm.handBack(one), id);
      await goes(id);
      await untilTabs(page, 2, 0);
      // The turn opens the form again, which empties it, and types a name of its own there.
      await until("the name of the second turn", async () =>
        (await nameOn(app, FORM)) === "Samira" ? true : undefined,
      );
    } finally {
      await app.close();
    }
  },
);

void test(
  "a tab of an archived application stays out of a new one, whose own tab keeps the page opened there",
  LIMIT,
  async () => {
    const { app, page, say } = await appWith("new-tab-left", LOOKS[0], [{ calls: [] }]);
    try {
      await send(page, say, forms.pageUrl("employer"));
      await untilEnded(page, "ended");
      const id = shownId(page);
      await opensOwn(page, say, 2, 1);
      await types(page, say, ACCOUNT, "Orchard Lane account");
      await page.evaluate(
        (application) => window.applycalm.moveApplication({ application, status: "archived" }),
        id,
      );
      await page.evaluate(() => {
        location.hash = "#workspace/new";
      });
      await until("the new application", () => (shownId(page) === id ? undefined : true));
      assert.equal(await page.evaluate(() => window.applycalm.getTabState()), undefined);
      await opensOwn(page, say, 2, 1);
      await types(page, say, FORM, "Job Application for Support Engineer at Orchard Lane");
      await untilTabs(page, 2, 1);
      assert.notEqual(findTab(app, FORM), undefined);
    } finally {
      await app.close();
    }
  },
);

void test(
  "over a page of the person's own the mark names the agent's tab, also once that one has no page",
  LIMIT,
  async () => {
    const turns = turnsIn("en", FORM, [WORKS, { calls: [], waits: true }]);
    const { app, page, say } = await appWith("new-tab-mark", LOOKS[0], turns);
    const bar = browserBar(page);
    try {
      await toFill(page, say, FORM);
      await bar.getByRole("button", { name: say("browser.takeControl") }).click();
      await untilEnded(page, "ended: tookControl");
      await opensOwn(page, say, 2, 1);
      await types(page, say, ACCOUNT, "Orchard Lane account");
      await strip(page, say)
        .first()
        .getByRole("button", { name: say("browser.closeTab") })
        .click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: say("browser.closeYes"), exact: true })
        .click();
      await bar.getByRole("button", { name: say("browser.handBack") }).click();
      // The agent opened no page yet, so its tab is empty and leaves the strip to the person's.
      await untilTabs(page, 2, 0);
      await strip(page, say).getByText("Orchard Lane account").click();
      await shown(bar.getByText(say("browser.agentDrivingOther"), { exact: true }), {
        timeout: STEP_MS,
      });
      assert.equal(await strip(page, say).count(), 1);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a page that did not open can be asked for again under the words that say so",
  LIMIT,
  async () => {
    const { app, page, say, picture } = await appWith("new-tab-failed", LOOKS[0], [{ calls: [] }]);
    const area = browserBar(page).locator("[data-part=page]");
    // Nothing answers at this port, which a browser may ask.
    const nowhere = "http://127.0.0.1:9/";
    try {
      await address(page, say).fill(nowhere);
      await address(page, say).press("Enter");
      await shown(area.getByText(say("browser.notOpened")), { timeout: STEP_MS });
      await picture("not-opened");
      const before = await page.evaluate(() => window.applycalm.getTabState());
      await area.getByRole("button", { name: say("browser.reload") }).click();
      await until("the page asked for again", async () => {
        const now = await page.evaluate(() => window.applycalm.getTabState());
        return now?.tabs[0]?.visit !== before?.tabs[0]?.visit ? true : undefined;
      });
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
