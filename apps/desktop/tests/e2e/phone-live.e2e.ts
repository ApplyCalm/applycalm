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
import { scriptedPhone } from "../scripted-phone.ts";
import { LIMIT, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { asking, cardOf, closeForms, keptAnswers } from "./approval-steps.ts";
import { heldIn, pressInBox } from "./box-file.ts";
import { CLOSE } from "./close-words.ts";
import { choose, handoff, read, tabPage, turnsIn, type, untilEnded } from "./fill-steps.ts";
import { type Hand, handOn, SCREEN } from "./phone-hand.ts";
import { fillsFrom, withPhone } from "./phone-person.ts";
import { HERE, phoneRow, removePhone } from "./phone-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
  await closeForms();
});
const FORM = forms.pageUrl("phone-apply");
const FRAMED = forms.pageUrl("phone-framed");
/** A form whose own script sends it once a start date is chosen, so ApplyCalm holds it. */
const SENDS = forms.pageUrl("choice-posts-here");
const LEFT = "Fill in the form yourself, please.";
const LEAVES = { calls: [read, handoff("unknown_question", LEFT)] };
const HELD = {
  calls: [read, choose("Start date", "March"), handoff("button_needs_human", LEFT)],
};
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

void test(
  "the person fills a form in steps from their phone, in Japanese, and presses Submit there",
  LIMIT,
  async () => {
    const { app, say, phone } = await withPhone("phone-live", "en", turnsIn("en", FORM, [LEAVES]));
    try {
      const hand = handOn(phone);
      const before = submitted();
      const application = await fillsFrom(hand, app.page, say, FORM);
      assert.equal(await hand.waitsFor("form"), application);
      const at = leftAlone(app, FORM);
      const wide = await at.evaluate(() => innerWidth);
      const tab = await hand.watches(application);
      // They see the tab, and touch nothing in it before Take control.
      assert.deepEqual([hand.last.control?.yours, hand.last.control?.locked], [false, null]);
      assert.equal(await hand.taps(at.locator("#full_name")), "noControl");
      await hand.takes(tab);
      await untilWide(at, SCREEN.width);
      await fillsForm(hand, at, "山田 花子", "大阪市");
      keep(hand, "filled-ja");
      assert.equal(submitted(), before);
      assert.equal(await hand.taps(at.locator("#submit")), "sent");
      await shown(at.getByText("Application received").first(), { timeout: STEP_MS });
      assert.equal(submitted(), before + 1);
      // The computer has the tab at its own size again once the phone looks away.
      await phone.send({ type: "unwatch" });
      await untilWide(at, wide);
      await untilApplied(app.page);
      await hand.untilNothing();
    } finally {
      await app.close();
    }
  },
);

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
      await pressInBox(folder, say("closing.title", { product: "ApplyCalm" }), 0);
      await until("the icon of the closed app", () => heldIn(folder, "app-icon"));
      await hand.takes(await hand.watches(application));
      await untilWide(at, SCREEN.width);
      await fillsForm(hand, at, "Rana Example", "大阪市");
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
  "a form that waits for the person goes from the phone that holds its tab alone, and once",
  LIMIT,
  async () => {
    const { app, say, phone } = await withPhone("phone-sends", "ar", turnsIn("ar", SENDS, [HELD]));
    try {
      const hand = handOn(phone);
      const before = submitted();
      const site = new URL(SENDS).host;
      const application = await fillsFrom(hand, app.page, say, SENDS);
      await hand.waitsFor("form");
      const card = app.page.getByRole("article").filter({ hasText: say("feed.held", { site }) });
      await shown(card, { timeout: STEP_MS });
      const [held] = (await hand.job(application)).forms ?? [];
      assert.deepEqual([held?.site, held?.ready], [site, true]);
      const send = { application, form: held?.form ?? "" };
      assert.equal((await hand.call("sendHeldForm", send)).done, false);
      const tab = await hand.watches(application);
      assert.equal(tab, held?.tab);
      keep(hand, "held");
      assert.equal((await hand.call("sendHeldForm", send)).done, false);
      assert.equal(submitted(), before);
      await hand.takes(tab);
      assert.equal((await hand.call("sendHeldForm", send)).done, true);
      await shown(app.page.getByText(say("feed.heldSent", { site })), { timeout: STEP_MS });
      assert.equal((await hand.call("sendHeldForm", send)).done, false);
      assert.equal(submitted(), before + 1);
      assert.deepEqual((await hand.job(application)).forms, []);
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
      await assert.rejects(back.until(() => undefined));
      await untilWide(at, wide);
      assert.throws(() => again.send({ type: "tap", id: 99, tab, picture: 1, x: 5, y: 5 }));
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

void test("the app never came to the front while the tests ran", neverInFront);
