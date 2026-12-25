// Background activity (ARCHITECTURE §6.5): the person picks when the checks nobody waits for run, a
// check waits for what they picked, and what they ask for never does. The computer's power is what
// the test writes in power.json, as no test locks or unplugs the owner's.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts background-activity
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { addApplication, type NewApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Locator, Page } from "playwright-core";
import type { PowerState } from "../../src/shared/background.ts";
import { type Language, parseSettings } from "../../src/shared/settings.ts";
import { startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { keepSent } from "./follow-ups-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { WAKES } from "./wake-words.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const LANGUAGES = ["en", "ar"] as const satisfies readonly Language[];
const MAIN = join(import.meta.dirname, "wake-main.ts");

const savedChoice = (userData: string) =>
  parseSettings(JSON.parse(readFileSync(join(userData, "settings.json"), "utf8"))).background;

/** The choices of the row or the window named by `label`. */
const group = (page: Page, say: Say, label: string) =>
  page.getByRole("radiogroup", { name: say(label), exact: true });

/** Waits until `choice` of the group `label` is the one that holds. */
const holds = (page: Page, say: Say, label: string, choice: string) =>
  shown(group(page, say, label).getByRole("radio", { name: choice, exact: true, checked: true }));

const button = (within: Page | Locator, say: Say, label: string) =>
  within.getByRole("button", { name: say(label), exact: true });

const LABEL = "settings.background.label";

/** Picks Battery saver in the row, whose words then tell what it does. */
async function pickSaver(page: Page, say: Say, userData: string): Promise<void> {
  const saver = say("settings.background.batterySaver");
  await holds(page, say, LABEL, say("settings.background.balanced"));
  await group(page, say, LABEL).getByRole("radio", { name: saver, exact: true }).click();
  await holds(page, say, LABEL, saver);
  await shown(page.getByText(say("settings.background.aboutBatterySaver"), { exact: true }));
  assert.equal(savedChoice(userData), "battery-saver");
}

/** Turns two rules off in one go in the window, which keeps both, as the second follows the first. */
async function ownRules(page: Page, window: Locator, say: Say): Promise<void> {
  const off = say("settings.background.off");
  const [locked, battery] = ["settings.background.locked", "settings.background.battery"];
  const offs = await Promise.all(
    [locked, battery].map((label) =>
      group(page, say, label).getByRole("radio", { name: off, exact: true }).elementHandle(),
    ),
  );
  await window.evaluate((_dialog, controls) => {
    for (const control of controls) if (control instanceof HTMLElement) control.click();
  }, offs);
  await holds(page, say, locked, off);
  await holds(page, say, battery, off);
}

for (const language of LANGUAGES)
  void test(
    `in ${language}, a profile is one press, and Details keeps the person's own rules until they go back`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`background-choice-${language}`);
      const app = await startApp(userData, { language, appearance: "light" });
      try {
        const { page } = app;
        await openSettings(page, "general");
        await pickSaver(page, say, userData);
        const details = button(page, say, "settings.background.details");
        await details.click();
        const name = say("settings.background.section");
        const window = page.getByRole("dialog", { name, exact: true });
        await shown(window);
        await ownRules(page, window, say);
        const own = { locked: false, lowPower: true, battery: false, checkDays: 3 };
        assert.deepEqual(savedChoice(userData), own);
        await button(window, say, "settings.background.done").click();
        await shown(window, { state: "detached" });
        await shown(page.getByText(say("settings.background.aboutOwn"), { exact: true }));
        const held = group(page, say, LABEL).getByRole("radio", { checked: true });
        assert.equal(await held.count(), 0);
        const focused = { words: say("settings.background.details") };
        await shownWhen(
          page,
          ({ words }) => document.activeElement?.textContent === words,
          focused,
        );

        await details.click();
        await button(window, say, "settings.background.reset").click();
        const locked = "settings.background.locked";
        await holds(page, say, locked, say("settings.background.on"));
        assert.equal(savedChoice(userData), "balanced");
      } finally {
        await app.close();
      }
    },
  );

const jobAt = (company: string, page: "employer" | "greenhouse" | "lever"): NewApplication => ({
  company,
  roleTitle: "Map designer",
  location: null,
  sourceUrl: forms.pageUrl(page),
  status: "in_progress",
});

/** How often the watch asked the job's address on `page`. The tab's requests name a browser. */
const watchAsked = (page: "employer" | "greenhouse" | "lever") =>
  forms.requests.filter(
    ({ path, agent }) => path === new URL(forms.pageUrl(page)).pathname && agent === "node",
  ).length;

async function untilAsked(page: "employer" | "greenhouse" | "lever"): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  while (watchAsked(page) === 0) {
    if (Date.now() > deadline) throw new Error(`The watch never asked ${page}`);
    // oxlint-disable-next-line eslint/no-await-in-loop -- one look after another
    await new Promise((resolve) => setImmediate(resolve));
  }
}

void test(
  "a check waits as the person picked, opening an application asks at once, and what waited runs after",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("background-waits");
    const [, opened = ""] = await keepSent(userData, [
      [jobAt("Orchard Lane", "employer"), undefined],
      [jobAt("Harbour Maps", "greenhouse"), undefined],
    ]);
    const power = (state: PowerState) =>
      writeFileSync(join(userData, "power.json"), JSON.stringify(state));
    power({ locked: true });
    const settings = {
      language: "en",
      appearance: "light",
      background: "battery-saver",
    } as const;
    const app = await startApp(userData, settings, { main: MAIN });
    try {
      const { page } = app;
      const wake = () => page.evaluate((words) => console.info(words), WAKES);
      const open = () => page.evaluate((id) => window.applycalm.checkPosting(id), opened);
      await wake();
      await open();
      assert.deepEqual([watchAsked("employer"), watchAsked("greenhouse")], [0, 1]);
      // Unlocked, but on battery, which Battery saver waits out and Balanced does not.
      power({ locked: false, onBattery: true });
      await wake();
      await open();
      assert.deepEqual([watchAsked("employer"), watchAsked("greenhouse")], [0, 2]);
      await openSettings(page, "general");
      await group(page, say, "settings.background.label")
        .getByRole("radio", { name: say("settings.background.balanced"), exact: true })
        .click();
      await untilAsked("employer");

      power({ locked: true });
      const added = addApplication(jobAt("Fern Hill", "lever"));
      const folder = join(userData, "workspace");
      await Effect.runPromise(Effect.provide(added, storageLayer(folder)));
      await wake();
      await open();
      assert.equal(watchAsked("lever"), 0);
      power({});
      await wake();
      await untilAsked("lever");
      assert.equal(watchAsked("employer"), 1);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
