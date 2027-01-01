// The person finishes an application from a scripted phone, in the app's own browser tab, over the
// real encrypted connection (ARCHITECTURE §8). Every press here is the phone's, and each site gets
// the form the person sent, once. The AI is the scripted stand-in. Made-up data only (rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-live
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { FrameLocator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { scriptedPhone, type ScriptedPhone } from "../scripted-phone.ts";
import { LIMIT, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { asking, cardOf, keptAnswers } from "./approval-steps.ts";
import { heldIn, pressInBox } from "./box-file.ts";
import { CLOSE } from "./close-words.ts";
import {
  browserBar,
  findTab,
  handoff,
  read,
  tabPage,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { type Hand, handOn, SCREEN } from "./phone-hand.ts";
import { fillsFrom, withPhone } from "./phone-person.ts";
import { HERE, phoneRow, removePhone } from "./phone-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const FORM = forms.pageUrl("phone-apply");
const FRAMED = forms.pageUrl("phone-framed");
const LEFT = "Fill in the form yourself, please.";
const LEAVES = { calls: [read, handoff("unknown_question", LEFT)] };
const submitted = () => forms.requests.filter((request) => request.submit).length;

const shots = join(import.meta.dirname, "../../dist/phone-live");
mkdirSync(shots, { recursive: true });
/** Keeps the last picture the phone got, for whoever reads this run. */
const keep = ({ last }: Hand, name: string) =>
  writeFileSync(join(shots, `${name}.jpg`), last.picture?.jpeg ?? "");

/** Waits until the page in the tab is as wide as `width` says, as it changes a moment later. */
const untilWide = (tab: Page, width: number) =>
  shownWhen(tab, ({ wide }) => innerWidth === wide, { wide: width }, { timeout: STEP_MS });

/** Waits until the page's thanks moved the one application to Applied, with no word of the person. */
const untilApplied = (page: Page) =>
  shownWhen(
    page,
    async () => (await window.applycalm.listApplications())[0]?.status === "applied",
    undefined,
    { timeout: STEP_MS },
  );

/** Fills the form's steps from the phone up to Submit: the name, a list, a message and a code. */
async function fillsForm(hand: Hand, on: Page | FrameLocator, name: string, city: string) {
  await hand.types(on.locator("#full_name"), name);
  await hand.chooses(on.locator("#city"), city);
  assert.equal(await on.locator("#city").inputValue(), city);
  assert.equal(await hand.taps(on.locator("#next")), "sent");
  const box = await hand.until(() => hand.last.box ?? undefined);
  assert.deepEqual(
    [box.kind, box.message],
    ["confirm", "Is your name written as in your passport?"],
  );
  assert.equal(await hand.makes({ type: "answerBox", box: box.id, ok: true }), "sent");
  await shown(on.locator("#code"), { timeout: STEP_MS });
  await hand.types(on.locator("#code"), "482916");
  assert.equal(await hand.taps(on.locator("#verify")), "sent");
  await shown(on.locator("#submit"), { timeout: STEP_MS });
  assert.equal(await on.locator("#shown").textContent(), `${name}, ${city}`);
}

/** The tab's page, whose own messages are left for the person to answer. */
function leftAlone(app: Parameters<typeof tabPage>[0], form: string): Page {
  const tab = tabPage(app, form);
  tab.on("dialog", () => undefined);
  return tab;
}

/** Hears what was still on its way to the phone, and then that the computer hung up. */
async function untilClosed(phone: ScriptedPhone): Promise<void> {
  if ((await phone.next()).type !== "closed") await untilClosed(phone);
}

void test(
  "with the window closed, the person fills the form from their phone and presses Submit there",
  LIMIT,
  async () => {
    const main = join(import.meta.dirname, "close-main.ts");
    const turns = turnsIn("en", FORM, [LEAVES]);
    const start = { ...HERE, main };
    const { app, say, phone, folder } = await withPhone("phone-closed", "en", turns, { start });
    try {
      const hand = handOn(phone);
      const before = submitted();
      const application = await fillsFrom(hand, app.page, say, FORM);
      await hand.waitsFor("form");
      const at = leftAlone(app, FORM);
      await app.page.evaluate((said) => console.info(said), CLOSE);
      await pressInBox(folder, say("closing.titlePhones", { product: "ApplyCalm" }), 0);
      await until("the icon of the closed app", () => heldIn(folder, "app-icon"));
      await hand.takes(await hand.watches(application));
      await untilWide(at, SCREEN.width);
      await fillsForm(hand, at, "山田 花子", "大阪市");
      keep(hand, "filled-ja");
      assert.equal(submitted(), before);
      assert.equal(await hand.taps(at.locator("#submit")), "sent");
      await shown(at.getByText("Application received").first(), { timeout: STEP_MS });
      assert.equal(submitted(), before + 1);
      await untilApplied(app.page);
      await hand.untilNothing();
      assert.ok(heldIn(folder, "app-icon"), "the window is closed still");
    } finally {
      await app.close();
    }
  },
);

void test(
  "a phone whose connection is cut takes the tab again, and one that is removed never does",
  LIMIT,
  async () => {
    const { app, say, phone, invite } = await withPhone(
      "phone-cut",
      "ar",
      turnsIn("ar", FORM, [LEAVES]),
    );
    try {
      const hand = handOn(phone);
      const before = submitted();
      const application = await fillsFrom(hand, app.page, say, FORM);
      await hand.waitsFor("form");
      const at = leftAlone(app, FORM);
      const wide = await at.evaluate(() => innerWidth);
      await hand.takes(await hand.watches(application));
      await hand.types(at.locator("#full_name"), "ليلى ");
      await untilWide(at, SCREEN.width);
      phone.leave();
      await untilWide(at, wide);
      // The same phone calls again with the key it has.
      const again = scriptedPhone(invite, phone.own);
      assert.deepEqual(await again.next(), { type: "opened" });
      const back = handOn(again);
      const tab = await back.watches(application);
      assert.equal(back.last.control?.yours, false);
      assert.equal(await at.locator("#full_name").inputValue(), "ليلى ");
      await back.takes(tab);
      await back.types(at.locator("#full_name"), "منصور");
      keep(back, "back-ar");
      assert.equal(await at.locator("#full_name").inputValue(), "ليلى منصور");
      await app.page.goto("applycalm://app/index.html#settings/phones");
      await shown(phoneRow(app.page, "Rana’s phone"));
      await removePhone(app.page, say, "Rana’s phone");
      await untilClosed(again);
      await untilWide(at, wide);
      assert.throws(
        () => again.send({ type: "tap", id: 99, tab, picture: 1, x: 5, y: 5 }),
        /The connection is not open/,
      );
      assert.equal(submitted(), before);
    } finally {
      await app.close();
    }
  },
);

void test(
  "the person fills and sends a form in a frame of another site from their phone, in Arabic",
  LIMIT,
  async () => {
    const turns = turnsIn("ar", FRAMED, [LEAVES]);
    const { app, say, phone } = await withPhone("phone-framed", "ar", turns);
    try {
      const hand = handOn(phone);
      const before = submitted();
      const application = await fillsFrom(hand, app.page, say, FRAMED);
      await hand.waitsFor("form");
      const at = leftAlone(app, FRAMED);
      const frame = at.frameLocator('iframe[title="Application form"]');
      await hand.takes(await hand.watches(application));
      await untilWide(at, SCREEN.width);
      await fillsForm(hand, frame, "ليلى منصور", "القاهرة");
      keep(hand, "framed-ar");
      assert.equal(submitted(), before);
      assert.equal(await hand.taps(frame.locator("#submit")), "sent");
      await shown(frame.getByText("Application received").first(), { timeout: STEP_MS });
      assert.equal(submitted(), before + 1);
      await untilApplied(app.page);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a phone that takes the tab while a step waits for a yes takes the card back as a no",
  LIMIT,
  async () => {
    const turns = turnsIn("en", FORM, [{ calls: [read, type("Full name", "Noor")], waits: true }]);
    const { app, say, phone } = await withPhone("phone-asked", "en", turns, { stepMode: "ask" });
    try {
      const hand = handOn(phone);
      const application = await fillsFrom(hand, app.page, say, FORM);
      await hand.waitsFor("approval", application);
      await asking(app.page, say("approval.steps"));
      const field = leftAlone(app, FORM).locator("#full_name");
      const noCard = () => shown(cardOf(app.page), { state: "hidden", timeout: STEP_MS });
      const tab = await hand.watches(application);
      // The first tap on a tab the agent fills takes it, and touches nothing.
      assert.equal(await hand.taps(field), "took");
      await untilEnded(app.page, "ended: tookControl");
      await noCard();
      assert.equal(await field.inputValue(), "");
      await hand.types(field, "Rana");
      // The next turn asks for its step anew, and Take control takes that card back too.
      assert.equal((await hand.call("handBack", { tab, application })).done, true);
      await asking(app.page, say("approval.steps"));
      await hand.takes(tab);
      await noCard();
      assert.equal(await field.inputValue(), "Rana");
      assert.deepEqual(await keptAnswers(app.page), ["unanswered", "unanswered"]);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a phone that takes a tab the person opened leaves the agent's fill as it is",
  LIMIT,
  async () => {
    const works = { calls: [read, type("Full name", "Noor")], waits: true };
    const turns = turnsIn("en", FORM, [works]);
    const { app, say, phone } = await withPhone("phone-own-tab", "en", turns);
    const { page } = app;
    try {
      const hand = handOn(phone);
      const application = await fillsFrom(hand, page, say, FORM);
      const field = leftAlone(app, FORM).locator("#full_name");
      await until("the agent's fill", async () =>
        (await field.inputValue()) === "Noor" ? true : undefined,
      );
      await browserBar(page)
        .getByRole("button", { name: say("browser.newTab"), exact: true })
        .last()
        .click();
      const address = page.getByRole("textbox", { name: say("browser.address") });
      await until("an empty tab", async () =>
        (await address.inputValue()) === "" ? true : undefined,
      );
      const links = forms.pageUrl("popups");
      await address.fill(links);
      await address.press("Enter");
      await shown(browserBar(page).getByText("Orchard Lane links"), { timeout: STEP_MS });
      await hand.takes(await hand.watches(application, links));
      const link = tabPage(app, links).getByRole("link", { name: "The job in a new tab" });
      assert.equal(await hand.taps(link), "sent");
      await until("the page of the link", () => findTab(app, forms.pageUrl("greenhouse")));
      await shown(browserBar(page).getByText(say("browser.agentDrivingFirst")));
      assert.equal(await field.inputValue(), "Noor");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
