// The phone app's own live tab against the whole app: the person takes the page from the agent,
// taps, zooms and scrolls it, sends the form, and loses the connection (ARCHITECTURE §8). Typing
// comes from the computer here, as the app does not do that yet. The AI is the scripted stand-in.
// Made-up data only (rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-app
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { handoff, read, tabPage, turnsIn, type } from "./fill-steps.ts";
import { openApp } from "./phone-app.ts";
import { fillsFrom, withPhone } from "./phone-person.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("phone-apply");
const FRAMED = forms.pageUrl("phone-framed");
const submitted = () => forms.requests.filter((request) => request.submit).length;
/** A phone with little room for the page, so that the form is longer than it. */
const LOW = { width: 390, height: 220 };
const FULL = { width: 390, height: 640 };

const untilWide = (tab: Page, width: number) =>
  shownWhen(tab, ({ wide }) => innerWidth === wide, { wide: width }, { timeout: STEP_MS });

/** The person scrolls the page with a finger while it is longer than its room, and back. */
async function scrolls(mine: Awaited<ReturnType<typeof openApp>>, at: Page) {
  mine.sized(LOW);
  await mine.shown("the low page", ({ drawn }) => drawn?.picture.height === LOW.height);
  mine.drags(40);
  await shownWhen(at, () => scrollY === 40, undefined, { timeout: STEP_MS });
  mine.drags(-40);
  await shownWhen(at, () => scrollY === 0, undefined, { timeout: STEP_MS });
  mine.sized(FULL);
  await mine.shown("the full page", ({ drawn }) => drawn?.picture.height === FULL.height);
}

void test(
  "the first tap in the phone app takes the page from the agent, and the next ones press on it",
  LIMIT,
  async () => {
    const fill = { calls: [read, type("Full name", "Rana Example")], waits: true };
    const { app, say, person, phone, invite } = await withPhone(
      "phone-app",
      "en",
      turnsIn("en", FORM, [fill]),
    );
    const application = await fillsFrom(person, app.page, say, FORM);
    const at = tabPage(app, FORM);
    at.on("dialog", () => undefined);
    await shownWhen(
      at,
      () => document.querySelector<HTMLInputElement>("#full_name")?.value === "Rana Example",
      undefined,
      { timeout: STEP_MS },
    );
    const wide = await at.evaluate(() => innerWidth);
    phone.leave();
    const mine = await openApp(phone.own, invite, application);
    try {
      const before = submitted();
      // They look at the page while the agent works, and it stays as wide as the computer has it.
      assert.equal(mine.page.shown().drawn?.picture.width, wide);
      assert.equal(mine.page.shown().yours, false);
      await mine.tapsOnce(at.locator("#next"));
      await mine.shown("control", ({ yours, told }) => yours && told === "took");
      assert.equal(mine.box(), null);
      await untilWide(at, FULL.width);
      await mine.shown("the narrow page", ({ drawn }) => drawn?.picture.width === FULL.width);

      await scrolls(mine, at);
      await at.locator("#city").selectOption("大阪市");

      await mine.zoomsTo(at.locator("#next"));
      assert.equal(mine.page.fingers.lie().zoom, 2);
      await mine.taps(at.locator("#next"), async () => mine.box() !== null);
      // The page's own message waits for the computer until the app can answer it.
      await mine.shown("where to go on", ({ told }) => told === "onComputer");
      mine.saysOk();
      await shown(at.locator("#code"), { timeout: STEP_MS });
      await at.locator("#code").fill("482916");
      await mine.taps(at.locator("#verify"), () => at.locator("#submit").isVisible());
      assert.equal(submitted(), before);
      await mine.taps(at.locator("#submit"), async () => submitted() > before);
      await shown(at.getByText("Application received").first(), { timeout: STEP_MS });
      assert.equal(submitted(), before + 1);
      // The page's size is the computer's own again once the person leaves the screen.
      mine.page.watched(false);
      await untilWide(at, wide);
    } finally {
      mine.close();
      await app.close();
    }
  },
);

void test(
  "the phone app shows an old page as old, takes it again and gives it back",
  LIMIT,
  async () => {
    const left = { calls: [read, handoff("unknown_question", "Fill it in, please.")] };
    const { app, say, person, phone, invite } = await withPhone(
      "phone-app-cut",
      "ar",
      turnsIn("ar", FRAMED, [left]),
    );
    const application = await fillsFrom(person, app.page, say, FRAMED);
    await person.waitsFor("form");
    phone.leave();
    const at = tabPage(app, FRAMED);
    at.on("dialog", () => undefined);
    const frame = at.frameLocator("iframe");
    const mine = await openApp(phone.own, invite, application);
    try {
      // No agent works, so a tap takes nothing.
      await mine.tapsOnce(frame.locator("#next"));
      await mine.shown("the word of the tap", ({ told }) => told === "takeFirst");
      await mine.page.takeControl();
      assert.deepEqual([mine.page.shown().yours, mine.page.shown().told], [true, undefined]);

      mine.link.back();
      const { old, drawn, yours } = mine.page.shown();
      assert.deepEqual([old, drawn !== undefined, yours], [true, true, false]);
      await mine.tapsOnce(frame.locator("#next"));
      mine.link.front();
      await mine.shown("a new picture", (one) => one.drawn !== undefined && !one.old);
      assert.equal(mine.box(), null);
      await mine.page.takeControl();
      await mine.shown("the narrow page", (one) => one.drawn?.picture.width === FULL.width);
      await mine.taps(frame.locator("#next"), async () => mine.box() !== null);
      mine.saysOk();
      await shown(frame.locator("#code"), { timeout: STEP_MS });
      await mine.page.handBack();
      assert.deepEqual([mine.page.shown().yours, mine.page.shown().told], [false, undefined]);
    } finally {
      mine.close();
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
