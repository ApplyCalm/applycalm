// What the guide to Tailscale says and keeps when something does not go as it should (ARCHITECTURE
// §8): a press that fails, Phone access off, a phone that says nothing, a read that fails, and
// another section of Settings in its place. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts tailscale-trouble
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { count, isolated } from "../../src/renderer/format.ts";
import { GUIDE_STEPS } from "../../src/renderer/settings/phones/tailscale-steps.ts";
import { parseSettings, type Settings } from "../../src/shared/settings.ts";
import { scriptedPhone } from "../scripted-phone.ts";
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
import { messagesOf } from "./messages.ts";
import { seesPage } from "./page-seen.ts";
import { accessChoice, portTaken, press } from "./phone-steps.ts";
import type { Cues, StartOptions } from "./start-options.ts";
import { without } from "./table-away.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/tailscale-trouble");
mkdirSync(shots, { recursive: true });
const SIZE = { width: 1280, height: 900 };
/** As long as the guide waits before it reads again, and a little. */
const LOOK_MS = 3100;

/** Phone access is on, and so is Tailscale. */
const ON = { env: ON_TAILSCALE, phones: { on: true } } as const;

interface At {
  readonly page: Page;
  readonly folder: string;
  readonly picture: (state: string) => Promise<unknown>;
}

/** Runs `body` on Settings' Phones of an app with `phones` in its settings. */
async function onPhones(
  language: Language,
  { env, ...settings }: Pick<Settings, "phones"> & { readonly env: Cues & StartOptions },
  body: (at: At) => Promise<void>,
): Promise<void> {
  const folder = freshFolder("tailscale-trouble");
  const appearance = language === "en" ? "light" : "dark";
  const app = await startApp(folder, { language, appearance, ...settings }, env);
  try {
    await setPageSize(app.page, SIZE);
    await openSettings(app.page, "phones");
    const picture = (state: string) =>
      app.page.screenshot({ path: join(shots, `${state}-${language}-${appearance}.png`) });
    await body({ page: app.page, folder, picture });
  } finally {
    await app.close();
  }
}

/** Whether the phones can be read now. The reads of before this one have come back by then. */
const reads = (page: Page) =>
  page.evaluate(() =>
    window.applycalm.getPhones().then(
      () => true,
      () => false,
    ),
  );

void test(
  "a press that failed is said right under its button, also in a step that is done",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const { port, frees } = await portTaken();
    const env = { ...AWAY, APPLYCALM_PHONE_ADDRESSES: `127.0.0.1 ::1 ${TAILSCALE_HERE}` } as const;
    try {
      await onPhones(
        "en",
        { env, phones: { on: true, port } },
        async ({ page, folder, picture }) => {
          await keeps((await addsNamed(page, say, folder, NAMES.en)).phone, port);
          await openSteps(page, say);
          await isAt(page, "en", "phone", 2);
          await press(page, say("settings.phones.guide.home.title"));
          const home = stepOf(page, "home");
          const failed = page.getByText(say("settings.phones.failed"), { exact: true });
          await withNoSave(folder, async () => {
            await home.getByRole("button", { name: say("settings.phones.otherPort") }).click();
            await shown(failed);
          });
          assert.deepEqual(
            [await failed.count(), await home.getByText(say("settings.phones.failed")).count()],
            [1, 1],
          );
          await picture("2-home-failed-folded");
        },
      );
    } finally {
      frees();
    }
  },
);

void test("the last step waits for no phone while Phone access is off", LIMIT, () => {
  const say = messagesOf("en");
  return onPhones("en", ON, async ({ page, folder, picture }) => {
    const { phone, port } = await addsNamed(page, say, folder, NAMES.en);
    await keeps(phone, port);
    await shown(page.getByText(say("settings.phones.overKept"), { exact: true }));
    await accessChoice(page, say, "off").click();
    await openSteps(page, say);
    await isAt(page, "en", "phone", 2);
    const step = stepOf(page, "phone");
    await shown(step.getByText(say("settings.phones.guide.home.accessOff"), { exact: true }));
    const waits = say("settings.phones.guide.phone.waits", { phones: isolated(NAMES.en) });
    assert.equal(await step.getByText(waits).count(), 0);
    await picture("3-phone-access-off");
    await press(page, say("settings.phones.guide.home.turnOn"));
    await shown(step.getByText(waits, { exact: true }));
  });
});

void test(
  "a phone that is here and says nothing of the address has a way on after a minute, and so has the next",
  LIMIT,
  () => {
    const say = messagesOf("en");
    return onPhones("en", ON, async ({ page, folder, picture }) => {
      const { phone: second, invite } = await addsNamed(page, say, folder, SECOND.en);
      second.leave();
      await addsNamed(page, say, folder, NAMES.en);
      await page.clock.install();
      await openSteps(page, say);
      await isAt(page, "en", "home", 1);
      const home = stepOf(page, "home");
      const has = (words: string) => home.getByText(words, { exact: true });
      const saves = (name: string) =>
        has(say("settings.phones.guide.home.saves", { phone: isolated(name) }));
      const step = count(GUIDE_STEPS.indexOf("phone") + 1, "en");
      const late = has(say("settings.phones.guide.home.savesLate", { step }));
      const network = has(say("settings.phones.guide.home.late"));
      await shown(saves(NAMES.en));
      await shown(has(say("settings.phones.guide.home.waits", { phones: isolated(SECOND.en) })));
      await page.clock.runFor(61_000);
      await shown(late);
      await shown(network);
      const again = scriptedPhone(invite, second.own);
      assert.deepEqual(await again.next(), { type: "opened" });
      // It came just now, so nothing is late yet, and it needs no look at the network.
      await shown(saves(SECOND.en));
      assert.deepEqual([await late.count(), await network.count()], [0, 0]);
      await page.clock.runFor(61_000);
      await shown(late);
      assert.equal(await network.count(), 0);
      await picture("2-home-saves-late");
    });
  },
);

void test(
  "a read that fails takes nothing from the page or the guide, and both say that they may be old",
  LIMIT,
  () => {
    const say = messagesOf("en");
    return onPhones("en", { env: AWAY }, async ({ page, folder, picture }) => {
      const old = page.getByText(say("settings.phones.old"), { exact: true });
      await page.clock.install();
      const back = without(folder, "paired_devices");
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      assert.equal(await reads(page), false);
      await shown(old);
      await shown(page.getByText(say("settings.phones.tailscaleOff"), { exact: true }));
      back();
      await says(page, TAILSCALE);
      // Nobody looks at the page, so it is not read again until somebody does.
      await seesPage(page, "hidden");
      await page.clock.runFor(LOOK_MS);
      assert.deepEqual([await reads(page), await old.count()], [true, 1]);
      await seesPage(page, "visible");
      await page.clock.runFor(LOOK_MS);
      await shown(page.getByText(say("settings.phones.tailscaleOn"), { exact: true }));
      assert.equal(await old.count(), 0);
      await openSteps(page, say);
      await isAt(page, "en", "home", 1);
      const again = without(folder, "paired_devices");
      await page.clock.runFor(LOOK_MS);
      const guide = page.getByRole("dialog", { name: say("settings.phones.guide.title") });
      await shown(guide.getByText(say("settings.phones.old"), { exact: true }));
      await isAt(page, "en", "home", 1);
      await picture("2-home-old");
      again();
      await guide.getByRole("button", { name: say("run.tryAgain"), exact: true }).click();
      await shown(old.first(), { state: "detached" });
    });
  },
);

void test("the code for a phone can be closed while the phones can't be read", LIMIT, () => {
  const say = messagesOf("en");
  return onPhones("en", ON, async ({ page, folder }) => {
    await press(page, say("settings.phones.showCode"));
    const code = page.getByRole("dialog", { name: say("settings.phones.add"), exact: true });
    await shown(code);
    const back = without(folder, "paired_devices");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    assert.equal(await reads(page), false);
    const old = page.getByText(say("settings.phones.old"), { exact: true });
    await shown(old, { state: "attached" });
    assert.equal(await code.count(), 1);
    await press(page, say("settings.phones.close"));
    await shown(code, { state: "detached" });
    await shown(old);
    back();
    await shown(old, { state: "detached" });
    assert.equal(await code.count(), 0);
  });
});

/** What the settings on the disk say of Phone access. */
const savedAccess = (folder: string) =>
  parseSettings(JSON.parse(readFileSync(join(folder, "settings.json"), "utf8"))).phones?.on;

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, Phone access that is on can be turned off while the page shows it as it was`,
    LIMIT,
    () => {
      const say = messagesOf(language);
      return onPhones(language, { env: AWAY }, async ({ page, folder, picture }) => {
        const [on, off] = [accessChoice(page, say, "on"), accessChoice(page, say, "off")];
        const back = without(folder, "paired_devices");
        await on.click();
        const old = page.getByText(say("settings.phones.old"), { exact: true });
        await shown(old);
        await until("Phone access on", async () => savedAccess(folder) || undefined);
        // Off was so when it was read last. It is not said to be so now, and can be pressed.
        assert.deepEqual([await on.isChecked(), await off.isChecked()], [false, false]);
        await picture("row-old");
        await off.click();
        await until("Phone access off", async () => savedAccess(folder) === false || undefined);
        back();
        // The page reads again by itself, so nobody has to press Try again.
        await shown(old, { state: "detached" });
        assert.equal(await off.isChecked(), true);
      });
    },
  );

void test("the guide closes as another section of Settings takes its place", LIMIT, () => {
  const say = messagesOf("en");
  return onPhones("en", { env: AWAY }, async ({ page }) => {
    await openSteps(page, say);
    await isAt(page, "en", "computer", 0);
    // Settings is a dialog itself, so the guide goes by its name.
    const guide = page.getByRole("dialog", { name: say("settings.phones.guide.title") });
    await shown(guide);
    const goes = (section: string) =>
      page.evaluate((to) => {
        location.hash = `#settings/${to}`;
      }, section);
    await goes("general");
    await shown(page.locator("[data-section=general]"), { timeout: STEP_MS });
    await shown(guide, { state: "detached" });
    await goes("phones");
    await shown(page.locator("[data-section=phones]"));
    assert.equal(await guide.count(), 0);
  });
});

void test("the app never came to the front while the tests ran", neverInFront);
