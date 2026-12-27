// The person uses the page of one application from a scripted phone while the agent works on another
// one, which the computer shows (ARCHITECTURE §8). The AI is the scripted stand-in. Made-up data only
// (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-apart
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { choose, findTab, handoff, read, tabPage, turnsIn } from "./fill-steps.ts";
import { firstTurnCalls, heard, send } from "./job-steps.ts";
import { type Hand, handOn, SCREEN } from "./phone-hand.ts";
import { fillsFrom, withPhone } from "./phone-person.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("phone-apply");
const OTHER = `${forms.pageUrl("greenhouse")}?other`;
/** A form whose own script sends it once a start date is chosen, so ApplyCalm holds it. */
const SENDS = forms.pageUrl("choice-posts-here");
const LEFT = "Fill in the form yourself, please.";
const LEAVES = { calls: [read, handoff("unknown_question", LEFT)] };
const HELD = {
  calls: [read, choose("Start date", "March"), handoff("button_needs_human", LEFT)],
};
const submitted = () => forms.requests.filter((request) => request.submit).length;
const lineOf = (page: Page) => page.evaluate(() => window.applycalm.getLine());
/** The address of the tab the computer shows. */
const onShow = (page: Page) =>
  page.evaluate(async () => (await window.applycalm.getTabState())?.address);

/**
 * Fills `form` up to the person's part, all from the phone, and starts another application, which
 * the computer shows and the agent works on until `ends` is called.
 */
async function besideAnother(name: string, form: string, fills: readonly object[]) {
  const over = join(freshFolder(`${name}-over`), "over");
  const other = { calls: firstTurnCalls(OTHER), endsWhen: over };
  const turns = turnsIn("en", form, [fills[0] ?? {}, other, ...fills.slice(1)]);
  const { app, say, phone, folder } = await withPhone(name, "en", turns);
  const ends = () => writeFileSync(over, "");
  const close = async () => {
    ends();
    await app.close();
  };
  try {
    const { page } = app;
    const hand = handOn(phone);
    const application = await fillsFrom(hand, page, say, form);
    await hand.waitsFor("form");
    await page.goto("applycalm://app/index.html#workspace/new");
    await send(page, say, OTHER);
    const working = await until("the other application at work", async () => {
      const { running } = await lineOf(page);
      return running !== null && running !== application ? running : undefined;
    });
    await until("its page on show", async () =>
      (await onShow(page)) === OTHER ? true : undefined,
    );
    return { app, say, hand, folder, application, working, ends, close };
  } catch (error) {
    await close();
    throw error;
  }
}

/** The computer still shows the other application, whose agent goes on. */
async function goesOn(page: Page, working: string) {
  assert.equal((await lineOf(page)).running, working);
  assert.equal(await page.evaluate(() => location.hash), `#workspace/${working}`);
  assert.equal(await onShow(page), OTHER);
}

/** Hands the page back from the phone, which then holds it no more and hears that it waits. */
async function handsBack(hand: Hand, tab: number, application: string) {
  assert.equal((await hand.call("handBack", { tab, application })).done, true);
  await hand.until(() => (hand.last.control?.yours === false ? true : undefined));
  assert.equal((await hand.job(application)).inLine, true);
}

void test(
  "the person uses a page from their phone while the agent works on another one, and hands it back",
  LIMIT,
  async () => {
    const before = submitted();
    const made = await besideAnother("phone-apart", FORM, [LEAVES, LEAVES]);
    const { app, hand, folder, application, working } = made;
    try {
      const { page } = app;
      const at = tabPage(app, FORM);
      const theirs = await until("the page of the other one", () => findTab(app, OTHER));
      const wide = await theirs.evaluate(() => innerWidth);
      // The page the agent reads is not theirs to use.
      const busy = await hand.watches(working);
      assert.equal(await hand.taps(theirs.locator("h1")), "noControl");
      assert.equal((await hand.call("takeControl", { tab: busy })).done, false);
      const tab = await hand.watches(application);
      await hand.takes(tab);
      await shownWhen(at, ({ width }) => innerWidth === width, SCREEN, { timeout: STEP_MS });
      await at.evaluate(() => Object.assign(window, { before: true }));
      assert.equal((await hand.call("reload", { tab })).done, true);
      await shownWhen(at, () => !("before" in window), {}, { timeout: STEP_MS });
      await hand.types(at.locator("#full_name"), "Mira Haddad");
      assert.equal(await at.locator("#full_name").inputValue(), "Mira Haddad");
      assert.equal(await theirs.evaluate(() => innerWidth), wide);
      await goesOn(page, working);
      await handsBack(hand, tab, application);
      const waits = [[application, "turn"]];
      const inLine = async () =>
        (await lineOf(page)).entries.map((one) => [one.application, one.why]);
      assert.deepEqual(await inLine(), waits);
      // A press in the page takes it back, as one at the computer does.
      await hand.takes(tab);
      assert.equal(await hand.taps(at.locator("h1")), "sent");
      await until("an empty line", async () => ((await inLine()).length === 0 ? true : undefined));
      await handsBack(hand, tab, application);
      assert.deepEqual(await inLine(), waits);
      await goesOn(page, working);
      const reads = heard(folder, "ac_browser_snapshot").length;
      made.ends();
      const [seen] = await until("the read of its next turn", () => {
        const now = heard(folder, "ac_browser_snapshot").slice(reads);
        return now.length > 0 ? now : undefined;
      });
      assert.match(JSON.stringify(seen), /Mira Haddad/);
      assert.equal(submitted(), before);
    } finally {
      await made.close();
    }
  },
);

void test(
  "a form that waits is sent from the phone while the agent works on another application",
  LIMIT,
  async () => {
    const before = submitted();
    const made = await besideAnother("phone-apart-sends", SENDS, [HELD]);
    const { app, say, hand, application, working } = made;
    try {
      const { page } = app;
      const [held] = (await hand.job(application)).forms ?? [];
      const site = new URL(SENDS).host;
      assert.deepEqual([held?.site, held?.ready], [site, true]);
      const sent = { application, form: held?.form ?? "" };
      assert.equal((await hand.call("sendHeldForm", sent)).done, false);
      const tab = await hand.watches(application);
      assert.equal(tab, held?.tab);
      assert.equal((await hand.call("sendHeldForm", sent)).done, false);
      await hand.takes(tab);
      assert.equal(submitted(), before);
      assert.equal((await hand.call("sendHeldForm", sent)).done, true);
      await until("the form at its site", () => (submitted() > before ? true : undefined));
      await goesOn(page, working);
      await page.goto(`applycalm://app/index.html#workspace/${application}`);
      await shown(page.getByText(say("feed.heldSent", { site })), { timeout: STEP_MS });
      assert.equal((await hand.call("sendHeldForm", sent)).done, false);
      assert.equal(submitted(), before + 1);
      assert.deepEqual((await hand.job(application)).forms, []);
    } finally {
      await made.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
