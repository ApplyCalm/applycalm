// A filled form whose page closed with the app (Next 888): the ready card says so, and has a button
// for each way on. One opens the page with nothing filled in, wherever its address leads. The other
// has the agent fill it again, which stops before Submit as the first fill did. The AI is the
// scripted stand-in and the pages come from the local server.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts gone-form
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, type RunningApp, shown, STEP_MS, watchFront } from "./app.ts";
import { browserBar, findTab, read, tabPage, untilEnded } from "./fill-steps.ts";
import { firstTurnCalls, runsShown, send, siteCard, toldTasks } from "./job-steps.ts";
import type { Say } from "./messages.ts";
import {
  cards,
  filledThenClosed,
  filling,
  goesTo,
  leads,
  LOOKS,
  nextStep,
  onShow,
  picturesOf,
  startsAgain,
  toForm,
  writes,
} from "./gone-steps.ts";
import { goTo, listed, signIs, signs, working } from "./sign-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const picture = picturesOf(fileURLToPath(new URL("../../dist/e2e/gone-form", import.meta.url)));

const PAGE = forms.pageUrl("greenhouse");
// The form's own address leads on to the page, as a link of a careers site does.
const FORM = new URL("/redirects/1", PAGE).href;
const TITLE = "Job Application for Support Engineer at Orchard Lane";
// Made-up data only (AGENTS.md, rule 8).
const NAME = "First name";
const FILL = filling(`${NAME} *`, "Rana", true);
// The agent opens the form again and works on, until the person stops it.
const STOPPED = { calls: [toForm, read], waits: true };

/** The form's page opens another tab beside it, which then shows, as a search result's does. */
async function opensAnother(app: RunningApp, address: string) {
  const { page } = app;
  await tabPage(app, address).evaluate(() => window.open("/account") !== null);
  await shown(browserBar(page).locator("[aria-current=true]", { hasText: "account" }), {
    timeout: STEP_MS,
  });
}

/** The person opens the form from the card. While its page is on its way the button says so. */
async function opensForm(app: RunningApp, say: Say, shot: string) {
  const { page } = app;
  const card = cards(page, say);
  const elsewhere = forms.pageUrl("account");
  await goesTo(page, say, elsewhere);
  const tab = await until("another page in the tab", async () => findTab(app, elsewhere));
  const gate = Promise.withResolvers<void>();
  await tab.route("**/redirects/1", (route) => gate.promise.then(() => route.continue()));
  await card.getByRole("button", { name: say("ready.openPage") }).click();
  const opening = card.getByRole("button", { name: say("ready.opening") });
  await shown(opening, { timeout: STEP_MS });
  assert.equal(await opening.getAttribute("aria-disabled"), "true");
  await picture(page, say, `${shot}-opening`);
  gate.resolve();
  await shown(card.getByText(say("ready.goneOpened"), { exact: true }), { timeout: STEP_MS });
  await shown(card.getByText(say("ready.openAgain"), { exact: true }));
  await shown(onShow(page, TITLE), { timeout: STEP_MS });
  assert.equal(await tabPage(app, PAGE).getByLabel(NAME).first().inputValue(), "");
  await picture(page, say, `${shot}-led-elsewhere`);
}

/** A form that changes its address at each step stays open, with what the person typed there. */
async function atSecondStep(app: RunningApp, say: Say, shot: string) {
  const { page } = app;
  const card = cards(page, say);
  await writes(app, PAGE, NAME, "Rana, by hand");
  const step = new URL("/session/42/step-2", PAGE).href;
  await tabPage(app, PAGE).evaluate((to) => history.pushState({}, "", to), step);
  await opensAnother(app, step);
  await card.getByRole("button", { name: say("ready.openPage") }).click();
  await shown(onShow(page, TITLE));
  await shown(card.getByText(say("ready.goneOpened"), { exact: true }));
  const field = tabPage(app, step).getByLabel(NAME).first();
  assert.equal(await field.inputValue(), "Rana, by hand");
  assert.equal(await leads(card, say("ready.fillAgain")), false);
  assert.equal(await card.getByRole("alert").count(), 0);
  await picture(page, say, `${shot}-second-step`);
}

/** The person stops the agent while it fills again: the card has the one way to go on. */
async function stopsEarly(page: Page, say: Say, shot: string) {
  const card = cards(page, say);
  await card.getByRole("button", { name: say("ready.fillAgain") }).click();
  await shown(card.getByText(say("ready.filling"), { exact: true }), { timeout: STEP_MS });
  assert.equal(await card.getByRole("button").count(), 0);
  await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
  await shown(card.getByRole("button", { name: say("ready.fillAgain") }), { timeout: STEP_MS });
  assert.equal(await page.getByText(say("status.ready"), { exact: true }).count(), 0);
  assert.equal(await page.getByRole("button", { name: say("run.tryAgain") }).count(), 0);
  await picture(page, say, `${shot}-stopped`);
}

for (const look of LOOKS)
  void test(
    `in ${look[0]}, a filled form gone with the app opens again wherever it leads, and is filled again on a press alone`,
    LIMIT,
    async () => {
      const { userData, id, say } = await filledThenClosed("gone-form", look, {
        form: FORM,
        fill: FILL,
      });
      const ran = toldTasks(userData).length;
      const app = await startsAgain(userData, look, id, [STOPPED, FILL]);
      const { page } = app;
      try {
        const card = cards(page, say);
        await shown(card.getByText(say("ready.gone"), { exact: true }), { timeout: STEP_MS });
        await shown(card.getByText(say("ready.goneFills"), { exact: true }));
        assert.equal(await card.getByRole("button", { name: say("ready.review") }).count(), 0);
        assert.equal(await leads(card, say("ready.fillAgain")), true);
        // Nowhere does the app call it ready.
        assert.equal(await page.getByText(say("status.ready"), { exact: true }).count(), 0);
        assert.equal(await nextStep(page), say("waiting.short.refill"));
        await picture(page, say, `${look[0]}-gone`);
        await opensForm(app, say, look[0]);
        await atSecondStep(app, say, look[0]);
        assert.equal((await runsShown(page)).length, ran - 1, "no turn starts for it");
        await stopsEarly(page, say, look[0]);
        await card.getByRole("button", { name: say("ready.fillAgain") }).click();
        await until("the form filled again", async () =>
          (await cards(page, say).count()) === 2 ? true : undefined,
        );
        await untilEnded(page, "ended");
        const last = cards(page, say).nth(1);
        await shown(last.getByText(say("status.ready"), { exact: true }), { timeout: STEP_MS });
        assert.equal(await leads(last, say("ready.review")), true);
        assert.equal(await card.getByRole("button", { name: say("ready.fillAgain") }).count(), 0);
        assert.equal(await tabPage(app, PAGE).getByLabel(NAME).first().inputValue(), "Rana");
        assert.equal(toldTasks(userData).length, ran + 2);
        await picture(page, say, `${look[0]}-filled`);
        const sent = forms.requests.filter((request) => request.submit);
        assert.deepEqual(sent, [], "only the person sends a form");
      } finally {
        await app.close();
      }
    },
  );

/** The list, the count and the row ask for the closed form by one rule, and a status chosen since ends it. */
async function onePlace(page: Page, say: Say, id: string) {
  await goTo(page, "#applications");
  await shown(listed(page, id).getByText(say("waiting.refill"), { exact: true }), {
    timeout: STEP_MS,
  });
  await signIs(page, say, "applications", say("frame.signs.needYou_one", { applications: "1" }));
  await goTo(page, `#workspace/${id}`);
  await page.locator("[data-part=agent] header [data-part=status]").click();
  await page.getByRole("option", { name: say("status.inProgress"), exact: true }).click();
  await until("no step on the row", async () =>
    (await working(page).locator("[data-next]").count()) === 0 ? true : undefined,
  );
  assert.equal(await signs(page, say, "applications"), 0);
}

void test("a job started meanwhile takes no tab the person writes the form in", LIMIT, async () => {
  const look = LOOKS[0];
  const { userData, id, say } = await filledThenClosed("gone-form-kept", look, {
    form: FORM,
    fill: FILL,
  });
  const other = forms.pageUrl("person-sends");
  const app = await startsAgain(userData, look, id, [{ calls: firstTurnCalls(other) }]);
  const { page } = app;
  try {
    await onePlace(page, say, id);
    // The card keeps its ways on under any status.
    const open = cards(page, say).getByRole("button", { name: say("ready.openPage") });
    await open.click({ timeout: STEP_MS });
    await shown(onShow(page, TITLE), { timeout: STEP_MS });
    const field = await writes(app, PAGE, NAME, "Rana, by hand");
    await page.evaluate(() => {
      location.hash = "#workspace/new";
    });
    await send(page, say, `${forms.pageUrl("employer")}?job=2`);
    await siteCard(page, say, other);
    assert.equal(await field.inputValue(), "Rana, by hand");
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
