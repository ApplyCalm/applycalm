// The guide to Tailscale in Settings' Phones (ARCHITECTURE §8), as a person goes through it who has
// nothing yet: no Phone access, no phone and no Tailscale. Each step ticks itself once the app sees
// it. No test has a network of Tailscale's, so a scripted phone keeps an address there that nothing
// answers at, and one that came by it stands in the app's own file. Made-up data only (rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts tailscale-guide
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { TAILSCALE_PAGES } from "@applycalm/core/phone-link/tailscale-pages";
import { count, either, isolated } from "../../src/renderer/format.ts";
import { qrSquares } from "../../src/renderer/settings/phones/qr-squares.ts";
import { GUIDE_STEPS, type GuideStep } from "../../src/renderer/settings/phones/tailscale-steps.ts";
import type { ScriptedPhone } from "../scripted-phone.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { heldIn } from "./box-file.ts";
import { AWAY, says } from "./close-steps.ts";
import { TAILSCALE, TAILSCALE_HERE } from "./close-words.ts";
import { messagesOf, type Say } from "./messages.ts";
import { seesPage } from "./page-seen.ts";
import {
  allowed,
  asks,
  codeInPanel,
  codeShown,
  portTaken,
  press,
  squaresDrawn,
} from "./phone-steps.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/tailscale-guide");
mkdirSync(shots, { recursive: true });
const ON_TAILSCALE = {
  ...AWAY,
  APPLYCALM_PHONE_ADDRESSES: `127.0.0.1 ${TAILSCALE_HERE}`,
} as const;
const NAMES = { en: "هاتف رنا", ar: "Rana's phone" } as const;
const SECOND = { en: "Rana's tablet", ar: "لوح رنا" } as const;

type Language = keyof typeof NAMES;
/** A picture of the page as the person sees it then. */
type Picture = (state: string) => Promise<unknown>;

const pictures =
  (page: Page, look: string): Picture =>
  (state) =>
    page.screenshot({ path: join(shots, `${state}-${look}.png`) });
const stepOf = (page: Page, step: GuideStep) => page.locator(`[data-step=${step}]`);
const openSteps = (page: Page, say: Say) => press(page, say("settings.phones.guide.show"));

/** Waits until the person is at `step`, with exactly `done` steps ticked. */
async function isAt(page: Page, language: Language, step: GuideStep, done: number): Promise<void> {
  const say = messagesOf(language);
  const [some, all] = [count(done, language), count(GUIDE_STEPS.length, language)];
  await shown(page.locator(`[data-step=${step}][aria-current=step]`), { timeout: STEP_MS });
  const words = say("settings.phones.guide.progress", { done: some, all });
  await shown(page.getByText(words, { exact: true }));
  assert.equal(await page.locator("[data-step][data-done]").count(), done);
  assert.equal(await page.locator("[data-step][aria-current]").count(), 1);
}

/** What the phone app says once its safe has the address. */
const keeps = (phone: ScriptedPhone, port: number) =>
  phone.send({
    type: "call",
    id: 1,
    name: "confirmPlace",
    input: { hosts: ["127.0.0.1", TAILSCALE_HERE], port },
  });

/** The app's own note of its one phone, as it stands once the phone came over Tailscale. */
function cameOnce(folder: string): void {
  const file = join(folder, "phone-tailscale.json");
  const kept = readFileSync(file, "utf8");
  assert.equal(kept.split('"came":false').length, 2);
  writeFileSync(file, kept.replace('"came":false', '"came":true'));
}

/** The download page, which opens in the person's own browser, or as an address where none does. */
async function opensPage(page: Page, say: Say, folder: string, picture: Picture): Promise<void> {
  const noBrowser = join(folder, "no-browser");
  writeFileSync(noBrowser, "");
  await press(page, say("settings.phones.guide.computer.page"));
  const address = stepOf(page, "computer").getByText(TAILSCALE_PAGES.computer, { exact: true });
  await shown(address);
  await picture("1-computer-no-browser");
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

/** From nothing to the last step, where only a phone that comes over Tailscale is missing. */
async function goesThrough(page: Page, language: Language, folder: string, picture: Picture) {
  const say = messagesOf(language);
  await openSettings(page, "phones");
  await shown(page.getByText(say("settings.phones.tailscaleOff")));
  await picture("row-off");
  await press(page, say("settings.phones.guide.open"));
  await isAt(page, language, "computer", 0);
  await picture("1-computer");
  await opensPage(page, say, folder, picture);
  await says(page, TAILSCALE);
  await isAt(page, language, "home", 1);
  const { phone, port } = await addsPhone(page, language, folder, picture);
  // The phone is here and knows the address, and nothing is ticked before it says that it keeps it.
  const waits = say("settings.phones.guide.home.waits", { phones: isolated(NAMES[language]) });
  await shown(stepOf(page, "home").getByText(waits, { exact: true }));
  await isAt(page, language, "home", 1);
  await picture("2-home-waits");
  await keeps(phone, port);
  await isAt(page, language, "phone", 2);
  await storeCodes(page, say, picture);
  await press(page, say("settings.phones.close"));
  const opener = page.getByRole("button", { name: say("settings.phones.guide.show") });
  await shown(opener.and(page.locator(":focus")));
  await shown(page.getByText(say("settings.phones.overKept"), { exact: true }));
  await picture("row-kept");
}

/** The guide once a phone came over Tailscale, first with that one and then with another beside it. */
async function isThrough(page: Page, language: Language, folder: string, picture: Picture) {
  const say = messagesOf(language);
  const done = page.getByText(say("settings.phones.guide.allDone"), { exact: true });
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
  await asks(page, say, await codeShown(page, say, folder), SECOND[language]);
  await press(page, say("settings.phones.allow"));
  await shown(page.getByText(say("settings.phones.overNotYet"), { exact: true }));
  await picture("row-two-phones");
  await openSteps(page, say);
  await shown(done);
  await shown(page.getByRole("dialog").getByText(say("settings.phones.overNotYet")));
  await picture("4-through-two-phones");
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} ${appearance}, the guide goes from nothing to a phone that connects from anywhere`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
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
        await openSettings(third.page, "phones");
        await press(third.page, say("settings.phones.guide.open"));
        await shown(third.page.getByText(say("settings.phones.guide.off"), { exact: true }));
        assert.equal(await third.page.locator("[data-step][data-done]").count(), 3);
        const fetch = say("settings.phones.guide.computer.page");
        assert.equal(await third.page.getByRole("button", { name: fetch }).count(), 0);
        await pictures(third.page, `${language}-${appearance}`)("4-through-tailscale-off");
      } finally {
        await third.close();
      }
    },
  );

/** Another program holds the port on a network: the step says so, and that its button did not help. */
async function isHeld(page: Page, language: Language, folder: string, picture: Picture) {
  const say = messagesOf(language);
  const home = stepOf(page, "home");
  const taken = home.getByText(say("settings.phones.portTakenPartly"), { exact: true });
  const failed = page.getByText(say("settings.phones.failed"), { exact: true });
  // The one that connected last stands first.
  const names = [SECOND[language], NAMES[language]].map(isolated);
  const waits = say("settings.phones.guide.home.waits", { phones: either(names, language) });
  await openSteps(page, say);
  await isAt(page, language, "home", 1);
  await shown(taken);
  await shown(home.getByText(waits, { exact: true }));
  await picture("2-home-port-taken");
  // A folder where the settings are written first.
  const inTheWay = join(folder, "settings.json.next");
  mkdirSync(inTheWay);
  await press(page, say("settings.phones.otherPort"));
  await shown(home.and(page.locator("[data-step]")).getByText(say("settings.phones.failed")));
  await picture("2-home-failed");
  await press(page, say("settings.phones.close"));
  await shown(failed, { state: "detached" });
  rmdirSync(inTheWay);
}

/** A phone that came at home is at the last step, which scrolls and says what is in the way too.
 * With another port it has to be added again, so the guide waits for it at home. */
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
        for (const name of [NAMES[language], SECOND[language]]) {
          const phone = await asks(page, say, await codeShown(page, say, folder), name);
          await press(page, say("settings.phones.allow"));
          await allowed(phone);
          last = phone;
        }
        await isHeld(page, language, folder, picture);
        assert.ok(last !== undefined);
        await keeps(last, port);
        await takesOther(page, language, picture);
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
        await page.evaluate(() =>
          Object.defineProperty(navigator, "platform", { value: "Linux x86_64" }),
        );
        await setPageSize(page, { width: 1280, height: 900 });
        await openSettings(page, "phones");
        await page.clock.install();
        await press(page, say("settings.phones.guide.open"));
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
        const late = say("settings.phones.guide.computer.late");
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
