// Background activity (ARCHITECTURE §6.5): the person picks when the checks nobody waits for run, a
// check waits for what they picked, and what they ask for never does. The computer's power is what
// the test writes in power.json, as no test locks or unplugs the owner's.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts background-activity
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  addApplication,
  listApplications,
  type NewApplication,
} from "@applycalm/core/applications";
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

const PROFILE_NAMES = {
  mac: ["balanced", "performance", "batterySaver"],
  windows: ["balanced", "batterySaver"],
} as const;

/** The profiles in view, each with its line under it, as the screen shows them. */
const profileLines = (page: Page, say: Say) =>
  group(page, say, LABEL).getByRole("radio").allInnerTexts();

/** Picks Battery saver, which marks it. Each profile said what it does before any was picked. */
async function pickSaver(page: Page, say: Say, userData: string): Promise<void> {
  const saver = say("settings.background.batterySaver");
  await holds(page, say, LABEL, say("settings.background.balanced"));
  const lines = await profileLines(page, say);
  assert.equal(lines.length, PROFILE_NAMES.mac.length);
  for (const [at, name] of PROFILE_NAMES.mac.entries()) {
    const [title, line = ""] = (lines[at] ?? "").split(/\n+/u);
    assert.equal(title, say(`settings.background.${name}`));
    assert.match(line, /\S+ \S+/u);
  }
  await group(page, say, LABEL).getByRole("radio", { name: saver, exact: true }).click();
  await holds(page, say, LABEL, saver);
  assert.equal(savedChoice(userData), "battery-saver");
}

const LOCKED = "settings.background.locked";
const BATTERY = "settings.background.battery";

/** Opens the window with the rules. */
async function openRules(page: Page, say: Say): Promise<Locator> {
  await button(page, say, "settings.background.change").click();
  const name = say("settings.background.change");
  const window = page.getByRole("dialog", { name, exact: true });
  await shown(window);
  return window;
}

/** Turns two rules off in one go in the window, which keeps both, as the second follows the first. */
async function ownRules(page: Page, window: Locator, say: Say): Promise<void> {
  const off = say("settings.background.off");
  const offs = await Promise.all(
    [LOCKED, BATTERY].map((label) =>
      group(page, say, label).getByRole("radio", { name: off, exact: true }).elementHandle(),
    ),
  );
  await window.evaluate((_dialog, controls) => {
    for (const control of controls) if (control instanceof HTMLElement) control.click();
  }, offs);
  await holds(page, say, LOCKED, off);
  await holds(page, say, BATTERY, off);
}

const focusOn = (page: Page, words: string) =>
  shownWhen(page, ({ expected }) => document.activeElement?.textContent === expected, {
    expected: words,
  });

/** With no check by itself there is nothing to pause, and the window says so. */
async function onlyOpened(page: Page, window: Locator, say: Say): Promise<void> {
  const often = "settings.background.often";
  const opened = say("settings.background.onlyOpened");
  await group(page, say, often).getByRole("radio", { name: opened, exact: true }).click();
  await holds(page, say, often, opened);
  await shown(window.getByText(say("settings.background.noPause"), { exact: true }));
  for (const label of [LOCKED, "settings.background.lowPower", BATTERY]) {
    const live = group(page, say, label).getByRole("radio", { disabled: false });
    // oxlint-disable-next-line eslint/no-await-in-loop -- one row after another
    assert.equal(await live.count(), 0);
  }
}

for (const language of LANGUAGES)
  void test(
    `in ${language}, a profile is one press, and the person's own rules stay until they go back`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`background-choice-${language}`);
      const app = await startApp(userData, { language, appearance: "light" });
      try {
        const { page } = app;
        await openSettings(page, "general");
        await pickSaver(page, say, userData);
        const window = await openRules(page, say);
        await ownRules(page, window, say);
        const own = { locked: false, lowPower: true, battery: false, checkDays: 3 };
        assert.deepEqual(savedChoice(userData), own);
        const done = say("settings.background.done");
        await button(window, say, "settings.background.done").click();
        await shown(window, { state: "detached" });
        await holds(page, say, LABEL, say("settings.background.own"));
        await focusOn(page, say("settings.background.change"));
        assert.equal((await profileLines(page, say)).length, 4);

        const again = await openRules(page, say);
        await onlyOpened(page, again, say);
        assert.deepEqual(savedChoice(userData), { ...own, checkDays: 0 });
        const reset = button(again, say, "settings.background.reset");
        await reset.focus();
        await page.keyboard.press("Enter");
        await holds(page, say, LOCKED, say("settings.background.on"));
        await shown(reset, { state: "detached" });
        await focusOn(page, done);
        assert.equal(savedChoice(userData), "balanced");
        await page.keyboard.press("Enter");
        await shown(again, { state: "detached" });
        assert.equal((await profileLines(page, say)).length, 3);
      } finally {
        await app.close();
      }
    },
  );

void test(
  "a choice that could not be saved says so under the section and in the window",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("background-failed");
    const app = await startApp(userData, { language: "en", appearance: "light" });
    try {
      const { page } = app;
      await openSettings(page, "general");
      // A folder where the settings file goes, so the next save cannot replace it.
      rmSync(join(userData, "settings.json"), { force: true });
      mkdirSync(join(userData, "settings.json", "kept"), { recursive: true });
      const saver = say("settings.background.batterySaver");
      await group(page, say, LABEL).getByRole("radio", { name: saver, exact: true }).click();
      const failed = say("settings.saveFailed");
      // The other sections of Settings hold the line too, hidden with them.
      const lines = page.getByText(failed, { exact: true }).filter({ visible: true });
      const section = page.locator("[data-part=background]");
      await shown(section.getByRole("alert").getByText(failed));
      assert.equal(await lines.count(), 1);
      await holds(page, say, LABEL, say("settings.background.balanced"));
      // It is said where the person is: in the window while that is open, and on the page after it.
      const window = await openRules(page, say);
      await shown(window.getByRole("alert").getByText(failed));
      assert.equal(await lines.count(), 1);
      await button(window, say, "settings.background.done").click();
      await shown(section.getByRole("alert").getByText(failed));
      const awake = group(page, say, "settings.keepAwake.label");
      await awake.getByRole("radio", { name: say("settings.keepAwake.off"), exact: true }).click();
      await shown(section.getByRole("alert"), { state: "detached" });
      await shown(lines);
      assert.equal(await lines.count(), 1);
    } finally {
      await app.close();
    }
  },
);

void test(
  "on Windows no profile, rule or word speaks of low power mode or of a Mac",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("background-windows");
    const settings = { language: "en", appearance: "light", background: "performance" } as const;
    const app = await startApp(userData, settings);
    try {
      const { page } = app;
      await page.evaluate(() => Object.defineProperty(navigator, "platform", { value: "Win32" }));
      await openSettings(page, "general");
      await holds(page, say, LABEL, say("settings.background.balanced"));
      const names = PROFILE_NAMES.windows.map((name) => say(`settings.background.${name}`));
      const lines = await profileLines(page, say);
      assert.deepEqual(
        lines.map((line) => line.split("\n")[0]),
        names,
      );
      // The whole section, as its description is where a Mac is named.
      const section = await page.locator("[data-part=background]").innerText();
      const window = await openRules(page, say);
      const read = [section, await window.innerText()].join("\n");
      assert.doesNotMatch(read, /low power|\bMac\b/iu);
      assert.equal(await window.getByRole("radiogroup").count(), 3);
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

async function until(met: () => boolean, what: string): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  while (!met()) {
    if (Date.now() > deadline) throw new Error(`Never came: ${what}`);
    // oxlint-disable-next-line eslint/no-await-in-loop -- one look after another
    await new Promise((resolve) => setImmediate(resolve));
  }
}
const untilAsked = (page: "employer" | "greenhouse" | "lever", times = 1) =>
  until(() => watchAsked(page) >= times, `request ${String(times)} for ${page}`);

/** The computer of the test: what it tells, and that the app looked at it. */
function computerOf(userData: string) {
  const asked = join(userData, "power-asked");
  const looks = () => (existsSync(asked) ? readFileSync(asked, "utf8").split("\n").length - 1 : 0);
  return {
    looks,
    /** Put in place whole, as the app may read it at any moment. */
    tells: (state: PowerState) => {
      const beside = join(userData, "power.json.new");
      writeFileSync(beside, JSON.stringify(state));
      renameSync(beside, join(userData, "power.json"));
    },
  };
}

/**
 * Wakes the computer while something holds the check back, and returns once that check is over.
 * Checks run in turn, so the look of a second wake comes after all the first one did.
 */
async function wakeHeld(page: Page, looks: () => number): Promise<void> {
  for (const wake of ["first", "second"]) {
    const before = looks();
    // oxlint-disable-next-line eslint/no-await-in-loop -- one wake after another
    await page.evaluate((words) => console.info(words), WAKES);
    // oxlint-disable-next-line eslint/no-await-in-loop -- the wake's own look
    await until(() => looks() > before, `the look of the ${wake} wake`);
  }
}

/** Waits until the first answer about `application` is kept, so opening it anew asks anew. */
async function answerKept(userData: string, application: string): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const read = Effect.provide(listApplications, storageLayer(join(userData, "workspace")));
  const state = async (): Promise<string | undefined> =>
    (await Effect.runPromise(read)).find(({ id }) => String(id) === application)?.postingState;
  // oxlint-disable-next-line eslint/no-await-in-loop -- one look after another
  while ((await state()) !== "open")
    if (Date.now() > deadline) throw new Error(`No answer kept for ${application}`);
}

/** Opens `application` from the list, as the person does. */
async function openFromList(page: Page, application: string): Promise<void> {
  await page.evaluate(() => {
    location.hash = "#applications";
  });
  await shown(page.locator("main li").first(), { timeout: STEP_MS });
  await page.evaluate((id) => {
    location.hash = `#workspace/${id}`;
  }, application);
  await shown(page.locator("[data-part=feed]"), { timeout: STEP_MS });
}

const WAITS = { language: "en", appearance: "light", background: "battery-saver" } as const;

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
    const { looks, tells } = computerOf(userData);
    tells({ locked: true });
    const app = await startApp(userData, WAITS, { main: MAIN });
    try {
      const { page } = app;
      await until(() => looks() > 0, "the look at the start");
      await wakeHeld(page, looks);
      await openFromList(page, opened);
      await untilAsked("greenhouse");
      await answerKept(userData, opened);
      assert.equal(watchAsked("employer"), 0);
      // Unlocked, but on battery, which Battery saver waits out and Balanced does not.
      tells({ locked: false, onBattery: true });
      await wakeHeld(page, looks);
      await openFromList(page, opened);
      await untilAsked("greenhouse", 2);
      assert.equal(watchAsked("employer"), 0);
      await openSettings(page, "general");
      await group(page, say, LABEL)
        .getByRole("radio", { name: say("settings.background.balanced"), exact: true })
        .click();
      await untilAsked("employer");

      const added = addApplication(jobAt("Fern Hill", "lever"));
      await Effect.runPromise(Effect.provide(added, storageLayer(join(userData, "workspace"))));
      for (const state of [{ locked: true }, { offline: true }]) {
        tells(state);
        // oxlint-disable-next-line eslint/no-await-in-loop -- one state after another
        await wakeHeld(page, looks);
        assert.equal(watchAsked("lever"), 0);
      }
      tells({});
      await page.evaluate((words) => console.info(words), WAKES);
      await untilAsked("lever");
      assert.equal(watchAsked("employer"), 1);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
