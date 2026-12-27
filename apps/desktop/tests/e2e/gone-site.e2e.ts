// A filled form whose page closed with the app, where more has to be settled before it is filled
// again: the person took back their yes to its site, says that the site is not the one, or may have
// sent the form already (Next 888, 939). The AI is the scripted stand-in and the pages come from
// the local server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts gone-site
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { tabPage } from "./fill-steps.ts";
import { firstTurnCalls, runsShown, siteCard, untilStatus } from "./job-steps.ts";
import {
  cards,
  filledThenClosed,
  filling,
  leads,
  LOOKS,
  nextStep,
  onShow,
  picturesOf,
  startsAgain,
} from "./gone-steps.ts";
import type { Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const picture = picturesOf(fileURLToPath(new URL("../../dist/e2e/gone-site", import.meta.url)));

const PAGE = forms.pageUrl("person-sends");
const TITLE = "Orchard Lane";
// Made-up data only (AGENTS.md, rule 8).
const FULL_NAME = "Full name";
const FILL = filling(FULL_NAME, "Rana Example");
const REFILL = filling(FULL_NAME, "Rana Example", true);
const arrives = { form: `${PAGE}#script=/sent/json`, fill: FILL };
const unclear = { form: `${PAGE}#loads=/sent/error`, fill: FILL };

/** The person takes back every yes to a site, as in Settings. */
const takesBack = (page: Page) =>
  page.evaluate(async () => {
    const sites = await window.applycalm.listConfirmedSites();
    for (const site of sites) await window.applycalm.revokeConfirmedSite(site.id);
  });

const sentLine = (page: Page) => page.locator('[data-part="sent-form"]');

const mainButtons = (page: Page) =>
  page.locator("[data-part=feed] button.bg-action, header button.bg-action").allTextContents();

/** Asks about the site once more from the card, and gives the card of the site. */
async function asksAgain(page: Page, say: Say, shot: string) {
  const card = cards(page, say);
  await shown(card.getByText(say("ready.siteTaken"), { exact: true }), { timeout: STEP_MS });
  assert.deepEqual(await mainButtons(page), [say("ready.confirmSite")], "one way on");
  assert.equal(await page.getByText(say("facts.siteConfirmed"), { exact: true }).count(), 0);
  assert.equal(await nextStep(page), say("waiting.short.site"));
  await picture(page, say, `${shot}-site-taken`);
  await card.getByRole("button", { name: say("ready.confirmSite") }).click();
  const ask = page.locator("[data-part=site-ask]");
  await shown(ask, { timeout: STEP_MS });
  assert.equal(await card.getByRole("button").count(), 0, "the card about the site leads");
  return ask;
}

for (const look of LOOKS)
  void test(
    `in ${look[0]}, a site taken back is confirmed again, which starts nothing but the press that asked for it`,
    LIMIT,
    async () => {
      const { userData, id, say } = await filledThenClosed("gone-site", look, arrives);
      const app = await startsAgain(userData, look, id, [REFILL]);
      const { page } = app;
      try {
        const card = cards(page, say);
        const open = card.getByRole("button", { name: say("ready.openPage") });
        await shown(open, { timeout: STEP_MS });
        const ran = (await runsShown(page)).length;
        // The card shows its buttons still, so the press finds the yes gone.
        await takesBack(page);
        await open.click();
        const first = await asksAgain(page, say, look[0]);
        await first.getByRole("button", { name: say("site.confirm") }).click();
        // The page opens by itself then, as that press asked for it.
        await shown(card.getByText(say("ready.goneOpened"), { exact: true }), { timeout: STEP_MS });
        await shown(onShow(page, TITLE), { timeout: STEP_MS });
        await shown(page.getByText(say("facts.siteConfirmed"), { exact: true }));
        await picture(page, say, `${look[0]}-confirmed-again`);
        assert.equal((await runsShown(page)).length, ran, "no turn starts for the yes");
        await tabPage(app, arrives.form)
          .getByRole("button", { name: "Submit application" })
          .click();
        await untilStatus(page, "applied");
        await shown(card.getByText(say("ready.record"), { exact: true }), { timeout: STEP_MS });
        assert.equal(await card.getByRole("button").count(), 0);
      } finally {
        await app.close();
      }
    },
  );

for (const look of LOOKS)
  void test(
    `in ${look[0]}, a no to the form's site leaves a record that no start of the app calls ready`,
    LIMIT,
    async () => {
      const { userData, id, say } = await filledThenClosed("gone-refused", look, arrives);
      const other = forms.pageUrl("greenhouse");
      const app = await startsAgain(userData, look, id, [{ calls: firstTurnCalls(other) }]);
      const isRecord = async (page: Page) => {
        await shown(cards(page, say).getByText(say("ready.record"), { exact: true }), {
          timeout: STEP_MS,
        });
        assert.equal(await cards(page, say).getByRole("button").count(), 0);
        assert.equal(await page.getByText(say("status.ready"), { exact: true }).count(), 0);
      };
      try {
        const { page } = app;
        await takesBack(page);
        await page.reload();
        const ask = await asksAgain(page, say, `${look[0]}-reloaded`);
        await ask.getByRole("button", { name: say("site.reject") }).click();
        await siteCard(page, say, other);
        await isRecord(page);
      } finally {
        await app.close();
      }
      // No turn starts, though the stand-in needs one to be there.
      const again = await startsAgain(userData, look, id, [REFILL]);
      try {
        await isRecord(again.page);
        assert.equal(await nextStep(again.page), say("waiting.short.site"));
        await picture(again.page, say, `${look[0]}-not-this-site`);
      } finally {
        await again.close();
      }
    },
  );

for (const look of LOOKS)
  void test(
    `in ${look[0]}, a form that may have been sent warns before it is filled again, until the person says it did not arrive`,
    LIMIT,
    async () => {
      const site = new URL(PAGE).host;
      const sends: Parameters<typeof filledThenClosed>[3] = async (app, say) => {
        await tabPage(app, unclear.form)
          .getByRole("button", { name: "Submit application" })
          .click();
        await shown(sentLine(app.page).getByText(say("feed.maybeSent", { site })), {
          timeout: STEP_MS,
        });
      };
      const { userData, id, say } = await filledThenClosed("gone-sent", look, unclear, sends);
      const app = await startsAgain(userData, look, id, [REFILL]);
      const { page } = app;
      try {
        const card = cards(page, say);
        await shown(card.getByText(say("ready.maybeSent"), { exact: true }), { timeout: STEP_MS });
        assert.equal(await card.getByRole("button", { name: say("ready.fillAgain") }).count(), 0);
        assert.deepEqual(await mainButtons(page), [say("workspace.markApplied")]);
        assert.equal(await nextStep(page), say("waiting.short.form"));
        await picture(page, say, `${look[0]}-may-be-sent`);
        await page.getByRole("button", { name: say("feed.notArrived") }).click();
        await shown(sentLine(page).getByText(say("feed.saidNotArrived", { site })), {
          timeout: STEP_MS,
        });
        assert.equal(await leads(card, say("ready.fillAgain")), true);
        await picture(page, say, `${look[0]}-did-not-arrive`);
        await card.getByRole("button", { name: say("ready.fillAgain") }).click();
        await until("the form filled again", async () =>
          (await cards(page, say).count()) === 2 ? true : undefined,
        );
        assert.equal(await leads(cards(page, say).nth(1), say("ready.review")), true);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
