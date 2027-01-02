// The guide to Tailscale in Settings' Phones (ARCHITECTURE §8), as a person goes through it who has
// nothing yet: no Phone access, no phone and no Tailscale. Each step ticks itself once the app sees
// it. No test has a network of Tailscale's, so a scripted phone keeps an address there that nothing
// answers at, and one that came by it stands in the app's own file. Made-up data only (rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts tailscale-guide
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { TAILSCALE_PAGES } from "@applycalm/core/phone-link/tailscale-pages";
import { isolated, listed } from "../../src/renderer/format.ts";
import { qrSquares } from "../../src/renderer/settings/phones/qr-squares.ts";
import { GUIDE_STEPS } from "../../src/renderer/settings/phones/tailscale-steps.ts";
import type { ScriptedPhone } from "../scripted-phone.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { heldIn } from "./box-file.ts";
import { AWAY, says } from "./close-steps.ts";
import { TAILSCALE, TAILSCALE_HERE } from "./close-words.ts";
import {
  addsNamed,
  isAt,
  keeps,
  type Language,
  NAMES,
  ON_TAILSCALE,
  openSteps,
  SECOND,
  stepOf,
  withNoSave,
} from "./guide-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { seesPage } from "./page-seen.ts";
import {
  allowed,
  asks,
  codeInPanel,
  phoneRow,
  portTaken,
  press,
  squaresDrawn,
} from "./phone-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/tailscale-guide");
mkdirSync(shots, { recursive: true });
/** A picture of the page as the person sees it then. */
type Picture = (state: string) => Promise<unknown>;

const pictures =
  (page: Page, look: string): Picture =>
  (state) =>
    page.screenshot({ path: join(shots, `${state}-${look}.png`) });

/** The app's own note of its one phone, as it stands once the phone came over Tailscale. */
function cameOnce(folder: string): void {
  const file = join(folder, "phone-tailscale.json");
  const kept = readFileSync(file, "utf8");
  assert.equal(kept.split('"came":false').length, 2);
  writeFileSync(file, kept.replace('"came":false', '"came":true'));
}

const onLinux = (page: Page) =>
  page.evaluate(() =>
    Object.defineProperty(navigator, "platform", { configurable: true, value: "Linux x86_64" }),
  );

/** The download page, which opens in the person's own browser, or as an address where none does. */
async function opensPage(page: Page, say: Say, folder: string, picture: Picture): Promise<void> {
  const noBrowser = join(folder, "no-browser");
  writeFileSync(noBrowser, "");
  await press(page, say("settings.phones.guide.computer.page"));
  const address = stepOf(page, "computer").getByText(TAILSCALE_PAGES.computer, { exact: true });
  await shown(address);
  await picture("1-computer-no-browser");
  await press(page, say("settings.outside.copyAddress"));
  await shown(page.getByRole("button", { name: say("pack.copied"), exact: true }));
  assert.equal(heldIn(folder, "copied"), TAILSCALE_PAGES.computer);
  rmSync(noBrowser);
  await press(page, say("settings.phones.guide.computer.page"));
  await shown(address, { state: "detached" });
  assert.equal(heldIn(folder, "opened-links"), `${TAILSCALE_PAGES.computer}\n`);
}

/** Turns Phone access on and adds a phone, both from the step that needs them. */
async function addsPhone(page: Page, language: Language, folder: string, picture: Picture) {
  const say = messagesOf(language);
  const home = stepOf(page, "home");
  await shown(home.getByText(say("settings.phones.guide.home.accessOff"), { exact: true }));
  await picture("2-home-access-off");
  await press(page, say("settings.phones.guide.home.turnOn"));
  await shown(home.getByText(say("settings.phones.guide.home.noPhone"), { exact: true }));
  await picture("2-home-no-phone");
  await press(page, say("settings.phones.guide.home.add"));
  const invite = await codeInPanel(page, say, folder);
  const phone = await asks(page, say, invite, NAMES[language]);
  await press(page, say("settings.phones.allow"));
  await allowed(phone);
  return { phone, port: invite.port };
}

/** The last step's code, for each of the two stores. */
async function storeCodes(page: Page, say: Say, picture: Picture): Promise<void> {
  const step = stepOf(page, "phone");
  await shown(step.getByText(say("settings.phones.guide.phone.stuck"), { exact: true }));
  assert.deepEqual(await squaresDrawn(page), qrSquares(TAILSCALE_PAGES.iPhone));
  await picture("3-phone");
  await page.getByRole("radio", { name: "Android", exact: true }).click();
  const store = say("settings.phones.guide.phone.playStore");
  await shown(step.getByText(say("settings.phones.guide.phone.scan", { store }), { exact: true }));
  assert.deepEqual(await squaresDrawn(page), qrSquares(TAILSCALE_PAGES.android));
  await picture("3-phone-android");
}

/** One that is added already can be another computer, so the step at home has the code for a phone
 * all the same. Closing it leads back. */
async function addsAnother(page: Page, language: Language, folder: string): Promise<void> {
  const say = messagesOf(language);
  const another = say("settings.phones.guide.home.another");
  await shown(stepOf(page, "home").getByText(another, { exact: true }));
  await press(page, say("settings.phones.guide.home.add"));
  await codeInPanel(page, say, folder);
  await press(page, say("settings.phones.close"));
  await isAt(page, language, "home", 1);
}

/** From nothing to the last step, where only a phone that comes over Tailscale is missing. */
async function goesThrough(page: Page, language: Language, folder: string, picture: Picture) {
  const say = messagesOf(language);
  await openSettings(page, "phones");
  await shown(page.getByText(say("settings.phones.tailscaleOff")));
  await picture("row-off");
  await openSteps(page, say);
  await isAt(page, language, "computer", 0);
  await picture("1-computer");
  await opensPage(page, say, folder, picture);
  await says(page, TAILSCALE);
  await isAt(page, language, "home", 1);
  const { phone, port } = await addsPhone(page, language, folder, picture);
  // The phone is here and knows the address, and nothing is ticked before it says that it keeps it.
  const saves = say("settings.phones.guide.home.saves", { phone: isolated(NAMES[language]) });
  await shown(stepOf(page, "home").getByText(saves, { exact: true }));
  await isAt(page, language, "home", 1);
  await picture("2-home-waits");
  await addsAnother(page, language, folder);
  await keeps(phone, port);
  await isAt(page, language, "phone", 2);
  await storeCodes(page, say, picture);
  await press(page, say("settings.phones.close"));
  const opener = page.getByRole("button", { name: say("settings.phones.guide.open") });
  await shown(opener.and(page.locator(":focus")));
  await shown(page.getByText(say("settings.phones.overKept"), { exact: true }));
  await picture("row-kept");
}

/** The guide once a phone came over Tailscale, first with that one and then with another beside it. */
async function isThrough(page: Page, language: Language, folder: string, picture: Picture) {
  const say = messagesOf(language);
  const phones = isolated(NAMES[language]);
  const done = page.getByText(say("settings.phones.guide.allDone", { phones }), { exact: true });
  await openSettings(page, "phones");
  await shown(page.getByText(say("settings.phones.overCame"), { exact: true }));
  await openSteps(page, say);
  await shown(done);
  await shown(page.getByText(say("settings.phones.guide.awake"), { exact: true }));
  assert.equal(await page.locator("[data-step][data-done]").count(), GUIDE_STEPS.length);
  await picture("4-through");
  // The steps are there for the next phone, folded.
  await press(page, say("settings.phones.guide.phone.title"));
  await shown(page.getByRole("radio", { name: "iPhone", exact: true }));
  await press(page, say("settings.phones.close"));
  await addsNamed(page, say, folder, SECOND[language]);
  await shown(page.getByText(say("settings.phones.overNotYet"), { exact: true }));
  await picture("row-two-phones");
  await openSteps(page, say);
  await shown(done);
  const dialog = page.getByRole("dialog");
  await shown(dialog.getByText(say("settings.phones.overNotYet")));
  // The words over it name the one that came, and the list holds the others.
  assert.equal(await dialog.getByText(say("settings.phones.overCame")).count(), 0);
  await picture("4-through-two-phones");
}

/** The guide of a person who is through, with Tailscale off on this computer since then. */
async function isOff(page: Page, language: Language, folder: string, picture: Picture) {
  const say = messagesOf(language);
  await openSettings(page, "phones");
  await page.clock.install();
  await openSteps(page, say);
  await shown(page.getByText(say("settings.phones.guide.off"), { exact: true }));
  assert.equal(await page.locator("[data-step][data-done]").count(), 3);
  const fetch = page.getByRole("button", { name: say("settings.phones.guide.computer.page") });
  assert.equal(await fetch.count(), 0);
  await page.clock.runFor(61_000);
  await shown(page.getByText(say("settings.phones.guide.computer.late"), { exact: true }));
  await picture("4-through-tailscale-off");
  await press(page, say("settings.phones.close"));
  // On Linux it has no window, so the line that signs in is what turns it on again.
  await onLinux(page);
  await openSteps(page, say);
  await shown(page.getByText(say("settings.phones.guide.offLinux"), { exact: true }));
  await press(page, say("settings.providers.copyCommand"));
  await shown(page.getByRole("button", { name: say("pack.copied"), exact: true }));
  assert.equal(heldIn(folder, "copied"), "sudo tailscale up");
  await page.clock.runFor(61_000);
  await shown(page.getByText(say("settings.phones.guide.computer.lateLinux"), { exact: true }));
  await picture("4-through-tailscale-off-linux");
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} ${appearance}, the guide goes from nothing to a phone that connects from anywhere`,
    LIMIT,
    async () => {
      const folder = freshFolder(`tailscale-guide-${language}`);
      const size = { width: 1280, height: 900 };
      const first = await startApp(folder, { language, appearance }, AWAY);
      try {
        await setPageSize(first.page, size);
        const picture = pictures(first.page, `${language}-${appearance}`);
        await goesThrough(first.page, language, folder, picture);
      } finally {
        await first.close();
      }
      cameOnce(folder);
      const second = await startApp(folder, undefined, ON_TAILSCALE);
      try {
        await setPageSize(second.page, size);
        const picture = pictures(second.page, `${language}-${appearance}`);
        await isThrough(second.page, language, folder, picture);
      } finally {
        await second.close();
      }
      // Tailscale is off the next day, and nothing asks for it to be fetched again.
      const third = await startApp(folder, undefined, AWAY);
      try {
        await setPageSize(third.page, size);
        const picture = pictures(third.page, `${language}-${appearance}`);
        await isOff(third.page, language, folder, picture);
      } finally {
        await third.close();
      }
    },
  );

/** Another program holds the port on a network: the step says so, and that its button did not help. */
async function isHeld(page: Page, language: Language, folder: string, picture: Picture) {
  const say = messagesOf(language);
  const home = stepOf(page, "home");
  await openSteps(page, say);
  await isAt(page, language, "home", 1);
  await shown(home.getByText(say("settings.phones.portTakenPartly"), { exact: true }));
  for (const name of [NAMES[language], SECOND[language]]) {
    const saves = say("settings.phones.guide.home.saves", { phone: isolated(name) });
    await shown(home.getByText(saves, { exact: true }));
  }
  // What helps comes before what is there for another phone.
  const both = [say("settings.phones.otherPort"), say("settings.phones.guide.home.add")];
  const buttons = await home.getByRole("button").allInnerTexts();
  assert.deepEqual(
    buttons.filter((name) => both.includes(name)),
    both,
  );
  await picture("2-home-port-taken");
  const failed = page.getByText(say("settings.phones.failed"), { exact: true });
  await withNoSave(folder, async () => {
    await press(page, say("settings.phones.otherPort"));
    await shown(home.getByText(say("settings.phones.failed")));
    await picture("2-home-failed");
    await press(page, say("settings.phones.close"));
    await shown(failed, { state: "detached" });
  });
}

/** A phone that came at home is at the last step, which scrolls and says what is in the way too.
 * With another port each has to be added again, which the step at home then says. */
async function takesOther(page: Page, language: Language, picture: Picture) {
  const say = messagesOf(language);
  const taken = say("settings.phones.portTakenPartly");
  await openSteps(page, say);
  await isAt(page, language, "phone", 2);
  await shown(stepOf(page, "phone").getByText(taken, { exact: true }));
  await picture("3-phone-port-taken");
  await press(page, say("settings.phones.otherPort"));
  await isAt(page, language, "home", 1);
  await shown(page.getByText(taken, { exact: true }), { state: "detached" });
  // Each goes to the front of the list as it is cut off, so their order is read here.
  const names = await until("both phones cut off", async () => {
    const { phones } = await page.evaluate(() => window.applycalm.getPhones());
    return phones.some(({ here }) => here) ? undefined : phones.map(({ name }) => isolated(name));
  });
  const again = say("settings.phones.guide.home.addAgain", { phones: listed(names, language) });
  await shown(stepOf(page, "home").getByText(again, { exact: true }));
  await picture("2-home-add-again");
}

/** The first of the two is added again from the step, and is at the last one. What was there of it
 * and of the other one stays in the list, which says what to do with it. */
async function addsAgain(page: Page, language: Language, folder: string, picture: Picture) {
  const say = messagesOf(language);
  await press(page, say("settings.phones.guide.home.add"));
  const invite = await codeInPanel(page, say, folder);
  const phone = await asks(page, say, invite, NAMES[language]);
  await press(page, say("settings.phones.allow"));
  await allowed(phone);
  const phones = isolated(SECOND[language]);
  const again = say("settings.phones.guide.home.addAgain", { phones });
  await shown(stepOf(page, "home").getByText(again, { exact: true }));
  await keeps(phone, invite.port);
  await isAt(page, language, "phone", 2);
  await press(page, say("settings.phones.close"));
  const [old, settled] = [say("settings.phones.addAgain"), say("settings.phones.addedAgain")];
  const [named, other] = [phoneRow(page, NAMES[language]), phoneRow(page, SECOND[language])];
  await shown(other.getByText(old, { exact: true }));
  // The one that was added again is asked for no more.
  await shown(named.getByText(settled, { exact: true }));
  assert.deepEqual([await named.count(), await named.getByText(old).count()], [2, 0]);
  assert.equal(await page.getByText(say("settings.phones.overAddedAgain")).count(), 1);
  await other.scrollIntoViewIfNeeded();
  await picture("list-add-again");
}

for (const [language, appearance] of [
  ["en", "dark"],
  ["ar", "light"],
] as const)
  void test(
    `in ${language} ${appearance}, a port that another program holds is said in the step that waits for two phones`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const { port, frees } = await portTaken();
      const folder = freshFolder(`tailscale-guide-port-${language}`);
      const app = await startApp(
        folder,
        { language, appearance, phones: { on: true, port } },
        { ...AWAY, APPLYCALM_PHONE_ADDRESSES: `127.0.0.1 ::1 ${TAILSCALE_HERE}` },
      );
      const { page } = app;
      try {
        // The smallest window, where the steps scroll between the title and Close.
        await setPageSize(page, { width: 960, height: 640 });
        await openSettings(page, "phones");
        const picture = pictures(page, `${language}-${appearance}`);
        let last: ScriptedPhone | undefined;
        for (const name of [NAMES[language], SECOND[language]])
          last = (await addsNamed(page, say, folder, name)).phone;
        await isHeld(page, language, folder, picture);
        assert.ok(last !== undefined);
        await keeps(last, port);
        await takesOther(page, language, picture);
        await addsAgain(page, language, folder, picture);
      } finally {
        await app.close();
        frees();
      }
    },
  );

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} ${appearance}, the guide on Linux has the line to paste, rests while the window is hidden and helps after a minute`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder(`tailscale-guide-linux-${language}`);
      const app = await startApp(folder, { language, appearance }, AWAY);
      const { page } = app;
      try {
        await onLinux(page);
        await setPageSize(page, { width: 1280, height: 900 });
        await openSettings(page, "phones");
        await page.clock.install();
        await openSteps(page, say);
        await isAt(page, language, "computer", 0);
        await press(page, say("settings.providers.copyCommand"));
        await shown(page.getByRole("button", { name: say("pack.copied"), exact: true }));
        assert.equal(heldIn(folder, "copied"), "sudo tailscale up");
        await seesPage(page, "hidden");
        await says(page, TAILSCALE);
        await page.clock.runFor(61_000);
        // A read of before this one would have come back by now.
        assert.equal((await page.evaluate(() => window.applycalm.getPhones())).tailscale, true);
        await isAt(page, language, "computer", 0);
        const late = say("settings.phones.guide.computer.lateLinux");
        await shown(page.getByText(late, { exact: true }));
        await pictures(page, `${language}-${appearance}`)("1-computer-linux");
        await seesPage(page, "visible");
        await isAt(page, language, "home", 1);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
