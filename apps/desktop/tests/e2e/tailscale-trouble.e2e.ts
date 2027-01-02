// What the guide to Tailscale says and keeps when something does not go as it should (ARCHITECTURE
// §8): a press that fails, Phone access off, a phone that says nothing, a read that fails, and
// another section of Settings in its place. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts tailscale-trouble
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { count, isolated } from "../../src/renderer/format.ts";
import { GUIDE_STEPS } from "../../src/renderer/settings/phones/tailscale-steps.ts";
import type { Settings } from "../../src/shared/settings.ts";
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
  stepOf,
  withNoSave,
} from "./guide-steps.ts";
import { messagesOf } from "./messages.ts";
import { accessChoice, portTaken, press } from "./phone-steps.ts";
import type { Cues, StartOptions } from "./start-options.ts";
import { without } from "./table-away.ts";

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

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a phone that is here and says nothing of the address has a way on after a minute`,
    LIMIT,
    () => {
      const say = messagesOf(language);
      return onPhones(language, ON, async ({ page, folder, picture }) => {
        await addsNamed(page, say, folder, NAMES[language]);
        await page.clock.install();
        await openSteps(page, say);
        await isAt(page, language, "home", 1);
        const home = stepOf(page, "home");
        const phone = isolated(NAMES[language]);
        await shown(
          home.getByText(say("settings.phones.guide.home.saves", { phone }), { exact: true }),
        );
        await page.clock.runFor(61_000);
        const step = count(GUIDE_STEPS.indexOf("phone") + 1, language);
        await shown(
          home.getByText(say("settings.phones.guide.home.savesLate", { step }), { exact: true }),
        );
        // It is at home already, so nothing tells the person to look at the network.
        assert.equal(await home.getByText(say("settings.phones.guide.home.late")).count(), 0);
        await picture("2-home-saves-late");
      });
    },
  );

void test(
  "a read that fails takes nothing from the page or the guide, and the next one goes on",
  LIMIT,
  () => {
    const say = messagesOf("en");
    return onPhones("en", { env: AWAY }, async ({ page, folder }) => {
      await page.clock.install();
      const back = without(folder, "paired_devices");
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      assert.equal(await reads(page), false);
      await shown(page.getByText(say("settings.phones.tailscaleOff"), { exact: true }));
      back();
      await says(page, TAILSCALE);
      await page.clock.runFor(LOOK_MS);
      await shown(page.getByText(say("settings.phones.tailscaleOn"), { exact: true }));
      await openSteps(page, say);
      await isAt(page, "en", "home", 1);
      const again = without(folder, "paired_devices");
      await page.clock.runFor(LOOK_MS);
      assert.equal(await reads(page), false);
      await isAt(page, "en", "home", 1);
      again();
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
