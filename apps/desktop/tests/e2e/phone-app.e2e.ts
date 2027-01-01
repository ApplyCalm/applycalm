// The phone app's own live tab against the whole app: the person takes the page from the agent,
// taps, types, zooms and scrolls it, chooses from its list, answers its message, sends the form, and
// loses the connection (ARCHITECTURE §8). The AI is the scripted stand-in. Made-up data only (rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-app
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { choose, handoff, read, tabPage, turnsIn, type } from "./fill-steps.ts";
import { type App, type keyboardOf, openApp } from "./phone-app.ts";
import { fillsFrom, withPhone } from "./phone-person.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("phone-apply");
const FRAMED = forms.pageUrl("phone-framed");
/** A page that puts its own field in use as it opens. */
const FOCUSED = forms.pageUrl("phone-focus");
/** A form whose own script sends it once a start date is chosen, so ApplyCalm holds it. */
const SENDS = forms.pageUrl("choice-posts-here");
const submitted = () => forms.requests.filter((request) => request.submit).length;
/** A phone with little room for the page, so that the form is longer than it. */
const LOW = { width: 390, height: 220 };
const FULL = { width: 390, height: 640 };

const untilWide = (tab: Page, width: number) =>
  shownWhen(tab, ({ wide }) => innerWidth === wide, { wide: width }, { timeout: STEP_MS });

/** The person scrolls the page with a finger while it is longer than its room, and back. */
async function scrolls(mine: App, at: Page) {
  mine.sized(LOW);
  await mine.shown("the low page", ({ drawn }) => drawn?.picture.height === LOW.height);
  mine.drags(40);
  await shownWhen(at, () => scrollY === 40, undefined, { timeout: STEP_MS });
  mine.drags(-40);
  await shownWhen(at, () => scrollY === 0, undefined, { timeout: STEP_MS });
  mine.sized(FULL);
  await mine.shown("the full page", ({ drawn }) => drawn?.picture.height === FULL.height);
}

/** The person takes the tab, and the phone's own bars then leave the page less room. */
async function takesWithLessRoom(mine: App) {
  const less = { width: FULL.width, height: 520 };
  const stop = mine.page.listen(() => {
    if (!mine.page.shown().yours) return;
    stop();
    mine.sized(less);
  });
  await mine.page.takeControl();
  const { drawn: first } = await mine.shown("the lower page", ({ drawn }) => {
    const { width, height } = drawn?.picture ?? {};
    return width === less.width && height === less.height;
  });
  // The note of the first picture of a size can have the size before, so another one follows.
  await mine.shown("the next picture", ({ drawn }) => (drawn?.key ?? 0) > (first?.key ?? 0));
}

const holds = (at: Locator, text: string) =>
  until(`the field to hold ${text}`, async () => (await at.inputValue()) === text || undefined);

/** The person writes on after the agent's name, with a keyboard that corrects a word, and fills in
 * the list. */
async function fills(mine: App, at: Page) {
  const name = at.locator("#full_name");
  const keyboard = await mine.opensKeyboard(name);
  // The page keeps its size under the keyboard, so nothing on it moves.
  assert.equal(await at.evaluate(() => innerHeight), FULL.height);
  keyboard.types(" Nuor");
  keyboard.corrects(4, "نور 🌸");
  await holds(name, "Rana Example نور 🌸");
  mine.closesKeyboard();
  const again = await mine.opensKeyboard(name);
  again.takesBack();
  again.takesBack();
  await holds(name, "Rana Example نور");
  again.presses("Tab");
  // The list has the focus now, and takes no text.
  await mine.shown("no keyboard", ({ typing }) => typing === undefined);
  mine.closesKeyboard();
  await mine.taps(at.locator("#city"), async () => mine.page.shown().list !== undefined);
  const options = mine.page.shown().list?.options.map(({ label }) => label);
  assert.deepEqual(options, ["Choose a city", "القاهرة", "大阪市"]);
  mine.page.picks(2);
  await holds(at.locator("#city"), "大阪市");
}

/** Presses Continue, and OK on the message the page asks with. */
async function continues(mine: App, next: Locator) {
  await mine.taps(next, async () => mine.page.shown().box !== undefined);
  assert.equal(mine.page.shown().box?.message, "Is your name written as in your passport?");
  mine.page.answers(true);
  await mine.shown("the message gone", ({ box }) => box === undefined);
}

/** The page moves on while the person types, to one whose own field takes nothing of it. */
async function movesOn(mine: App, at: Page, keyboard: ReturnType<typeof keyboardOf>) {
  const document = mine.page.shown().drawn?.picture.document;
  await at.evaluate((next) => location.assign(next), FOCUSED);
  await mine.shown(
    "the next page",
    ({ drawn }) => drawn?.picture.document !== undefined && drawn.picture.document !== document,
  );
  await shownWhen(at, () => window.document.activeElement?.id === "email", undefined, {
    timeout: STEP_MS,
  });
  keyboard.types("77");
  keyboard.presses("Tab");
  // What the person taps goes in behind anything sent before it.
  await mine.taps(at.locator("h1"), async () => true);
  assert.equal(await at.locator("#email").inputValue(), "");
  assert.equal(mine.page.shown().typing, undefined);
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
      assert.equal(mine.page.shown().box, undefined);
      await untilWide(at, FULL.width);
      await mine.shown("the narrow page", ({ drawn }) => drawn?.picture.width === FULL.width);

      await scrolls(mine, at);
      await fills(mine, at);

      await mine.zoomsTo(at.locator("#next"));
      assert.equal(mine.page.fingers.lie().zoom, 2);
      await continues(mine, at.locator("#next"));
      const code = at.locator("#code");
      await shown(code, { timeout: STEP_MS });
      (await mine.opensKeyboard(code)).types("482916");
      await holds(code, "482916");
      mine.closesKeyboard();
      await mine.taps(at.locator("#verify"), () => at.locator("#submit").isVisible());
      assert.equal(await at.locator("#shown").innerText(), "Rana Example نور, 大阪市");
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
      assert.equal(mine.page.shown().box, undefined);
      await takesWithLessRoom(mine);
      assert.equal(await mine.answerTo(frame.locator("h1")), "sent");
      await continues(mine, frame.locator("#next"));
      const code = frame.locator("#code");
      await shown(code, { timeout: STEP_MS });
      // A frame of another site takes the phone's text too, once the person tapped in it.
      const keyboard = await mine.opensKeyboard(code);
      keyboard.types("48291٦");
      keyboard.corrects(1, "6");
      await holds(code, "482916");
      await movesOn(mine, at, keyboard);
      await mine.page.handBack();
      assert.deepEqual([mine.page.shown().yours, mine.page.shown().told], [false, undefined]);
    } finally {
      mine.close();
      await app.close();
    }
  },
);

void test(
  "Send it in the phone app sends the form the computer held, once and only with control",
  LIMIT,
  async () => {
    const leaves = handoff("button_needs_human", "Look at the form, please.");
    const held = { calls: [read, choose("Start date", "March"), leaves] };
    const { app, say, person, phone, invite } = await withPhone(
      "phone-app-sends",
      "en",
      turnsIn("en", SENDS, [held]),
    );
    const application = await fillsFrom(person, app.page, say, SENDS);
    await person.waitsFor("form");
    const [waiting] = (await person.job(application)).forms ?? [];
    assert.equal(waiting?.ready, true);
    phone.leave();
    const mine = await openApp(phone.own, invite, application);
    try {
      const before = submitted();
      const sends = () => mine.page.sendsForm(waiting?.form ?? "");
      await sends();
      assert.equal(mine.page.shown().told, "refused");
      await mine.page.takeControl();
      await mine.shown("the narrow page", ({ drawn }) => drawn?.picture.width === FULL.width);
      // The page answers no question while its form waits, so the finger goes to a place on it.
      const { fingers } = mine.page;
      fingers.touches([{ id: 1, x: 60, y: 60 }], 0);
      fingers.touches([], 10);
      await mine.shown("the word of the tap", ({ told }) => told === "missed");
      assert.equal(submitted(), before);
      await sends();
      await shownWhen(
        app.page,
        async () => (await window.applycalm.listApplications())[0]?.status === "applied",
        undefined,
        { timeout: STEP_MS },
      );
      assert.equal(submitted(), before + 1);
      await sends();
      assert.equal(submitted(), before + 1);
    } finally {
      mine.close();
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
