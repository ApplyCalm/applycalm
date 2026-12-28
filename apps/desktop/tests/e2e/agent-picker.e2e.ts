// The agent picker in the Workspace's message box and the feed's line when another agent takes an
// application over (T3_FEATURES row 68): reviewed on made-up data in English and Arabic, light and
// dark, at the usual and the smallest size, and a live app whose next turn runs on the agent picked.
// It keeps a picture of each in apps/desktop/dist/e2e/agent-picker for the owner.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts agent-picker
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import {
  BARE_MODEL as BARE,
  LONG_ACCOUNT,
  SLOW_MODEL as SLOW,
  SLOW_SPEED,
  WIDE_MODEL as WIDE,
} from "../../src/renderer/preview/data/picker.ts";
import { ACCOUNTS } from "../../src/renderer/preview/data/providers.ts";
import type { Appearance, Language } from "../../src/shared/settings.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { firstTurnCalls, runsShown, send, stopNote } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { buttonInSight, pressDone } from "./picker-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const SIZES = [
  { width: 1280, height: 800 },
  { width: 960, height: 640 },
] as const;
const [WORK] = ACCOUNTS;
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "agent-picker",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** The pressed Stop. The line of the run reads so too, before it. */
const stoppingOf = (page: Page, say: Say) =>
  page.getByRole("button", { name: say("composer.stopping"), exact: true }).last();
const pickerOf = (page: Page) => page.locator("[data-part=agent-picker]");
const menuOf = (page: Page) => page.locator("[data-part=agent-popup]");
const lineOf = (page: Page) => page.locator("[data-part=agent-changed]");

/** Opens the picker, and waits for its menu with the group named `group`. */
async function openPicker(page: Page, group: string): Promise<void> {
  await pickerOf(page).click();
  await shown(menuOf(page).getByText(group, { exact: true }));
}

/** The left and right edges of the one part a selector finds. */
const edgesOf = (page: Page, selector: string) =>
  page.locator(selector).evaluate((found) => {
    const { left, right } = found.getBoundingClientRect();
    return { left, right };
  });

/** Whether the picker's open menu lies inside the agent pane, and whether it reaches the browser. */
async function menuPlace(page: Page): Promise<{ inPane: boolean; overBrowser: boolean }> {
  const [menu, pane, browser] = await Promise.all([
    edgesOf(page, "[data-part=agent-popup]"),
    edgesOf(page, "[data-part=agent]"),
    edgesOf(page, "[data-part=browser]"),
  ]);
  return {
    inPane: menu.left >= pane.left && menu.right <= pane.right,
    overBrowser: menu.left < browser.right && browser.left < menu.right,
  };
}

/** Whether the open menu is as wide as the message box, and ends over the box's top. */
const menuOverBox = (page: Page) =>
  pickerOf(page).evaluate((button) => {
    const box = button.closest("form")?.getBoundingClientRect();
    const menu = document.querySelector("[data-part=agent-popup]")?.getBoundingClientRect();
    if (box === undefined || menu === undefined) throw new Error("No message box or no menu");
    return { asWide: Math.abs(menu.width - box.width) < 1, over: menu.bottom <= box.top };
  });

const speedOf = (page: Page, say: Say) =>
  menuOf(page).getByRole("radiogroup", { name: say("composer.speed"), exact: true });

/** The edges of the one part of the picker's menu named `part`. */
const boxOf = (page: Page, part: string) =>
  page.locator(`[data-part=agent-popup] [data-part=${part}]`).evaluate((found) => {
    const { left, right, top, bottom } = found.getBoundingClientRect();
    return { left, right, top, bottom };
  });

/** Whether the reasoning levels stand beside the models, after them, with the speed under both. */
async function columns(page: Page): Promise<{ beside: boolean; speedUnder: boolean }> {
  const [models, efforts, speed, rtl] = await Promise.all([
    boxOf(page, "agent-models"),
    boxOf(page, "agent-efforts"),
    boxOf(page, "agent-speed"),
    page.evaluate(() => document.dir === "rtl"),
  ]);
  const follows = rtl ? efforts.right <= models.left : efforts.left >= models.right;
  return {
    beside: follows && efforts.top < models.bottom && models.top < efforts.bottom,
    speedUnder: speed.top >= Math.max(models.bottom, efforts.bottom),
  };
}

/** The words of the menu's items that are cut short. */
const cutItems = (page: Page) =>
  menuOf(page)
    .locator(":is([role=option], [role=radio]) .truncate")
    .evaluateAll((labels) =>
      labels
        .filter((label) => label.scrollWidth > label.clientWidth)
        .map((label) => label.textContent),
    );

/** The cut words of the menu's items whose first letter is cut away. A cut name keeps its start. */
const cutAtStart = (page: Page) =>
  menuOf(page)
    .locator(":is([role=option], [role=radio]) .truncate")
    .evaluateAll((labels) =>
      labels
        .filter((label) => {
          if (label.scrollWidth <= label.clientWidth) return false;
          const words = document.createTreeWalker(label, NodeFilter.SHOW_TEXT).nextNode();
          if (words === null) return false;
          const first = document.createRange();
          first.setStart(words, 0);
          first.setEnd(words, 1);
          const letter = first.getBoundingClientRect();
          const box = label.getBoundingClientRect();
          return letter.left < box.left - 1 || letter.right > box.right + 1;
        })
        .map((label) => label.textContent),
    );

/** The menu's choices whose words, were they cut, no hover would tell whole. Every choice cuts. */
const untoldItems = (page: Page) =>
  menuOf(page)
    .locator(":is([role=option], [role=radio])")
    .evaluateAll((items) =>
      items
        .filter((item) => {
          const words = item.querySelector(".truncate");
          return words === null || words.getAttribute("title") !== words.textContent;
        })
        .map((item) => item.textContent),
    );

/** The speeds whose part runs past the row of speeds, or the row's past the menu. */
const speedsOutside = (page: Page) =>
  page.locator("[data-part=agent-popup] [data-part=agent-speed]").evaluate((row) => {
    const menu = row.closest("[data-part=agent-popup]")?.getBoundingClientRect();
    if (menu === undefined) throw new Error("The speeds stand outside a menu");
    const outside = (box: DOMRect) => box.left < menu.left || box.right > menu.right;
    return [row, ...row.querySelectorAll("[role=radio]")]
      .filter((part) => outside(part.getBoundingClientRect()))
      .map((part) => part.textContent);
  });

/**
 * The keys of the levels and speeds, as T3 Code's: Tab and Shift with Tab move between the speeds
 * and back to the picked level, Down moves through the levels, and Enter picks.
 */
async function pickByKeys(page: Page, say: Say): Promise<void> {
  const fastOn = pickerOf(page).getByText(say("composer.fastOn"), { exact: true });
  // The turn starts on Fast, so Standard is picked first, and Tab then has Fast to pick.
  await speedOf(page, say)
    .getByRole("radio", { name: say("settings.providers.speed.standard") })
    .click();
  await shown(fastOn, { state: "hidden" });
  assert.equal(await pickerOf(page).locator("svg.lucide-zap").count(), 0);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await shown(fastOn);
  assert.equal(await pickerOf(page).locator("svg.lucide-zap").count(), 1);
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await shown(fastOn, { state: "hidden" });
  // Back on the picked level, Low, Down goes on to the last.
  await page.keyboard.press("Shift+Tab");
  for (let level = 0; level < 4; level += 1) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await shown(pickerOf(page).getByText(say("settings.providers.effort.max")));
}

/** A model that offers no reasoning level and no speed says so, and shows no speed to pick. */
async function pickBare(page: Page, say: Say, name: string): Promise<void> {
  await menuOf(page).getByRole("option", { name: BARE }).click();
  const efforts = page.locator("[data-part=agent-popup] [data-part=agent-efforts]");
  await shown(efforts.getByText(say("composer.noEffort"), { exact: true }));
  await shown(speedOf(page, say), { state: "hidden" });
  await page.screenshot({ path: join(shots, `${name}-menu-bare.png`) });
}

/** A speed is offered whatever the levels are, and a name wider than the menu is cut inside it. */
async function pickSlow(page: Page, say: Say, name: string): Promise<void> {
  await menuOf(page).getByRole("option", { name: SLOW }).click();
  await shown(menuOf(page).getByText(say("composer.noEffort")));
  await shown(speedOf(page, say));
  assert.deepEqual(await speedsOutside(page), []);
  // The row under the pointer gives its star some of the name's room.
  await page.mouse.move(0, 0);
  assert.deepEqual(await cutItems(page), [LONG_ACCOUNT.name, WIDE, SLOW_SPEED]);
  assert.deepEqual(await cutAtStart(page), []);
  assert.deepEqual(await untoldItems(page), []);
  await page.screenshot({ path: join(shots, `${name}-menu-speed.png`) });
}

/** A cut model name keeps its start beside the note that it is Codex's own, and beside its mark. */
async function pickWide(page: Page, say: Say, name: string): Promise<void> {
  await menuOf(page).getByRole("option", { name: LONG_ACCOUNT.name }).click();
  const own = `${WIDE} ${say("composer.ownModel")}`;
  const wide = menuOf(page).getByRole("option", { name: own, exact: true });
  await shown(wide);
  assert.deepEqual(await cutAtStart(page), []);
  await page.screenshot({ path: join(shots, `${name}-menu-wide.png`) });
  await wide.click();
  await shown(wide.locator("svg.lucide-check"));
  // The model's own labels still show when an id is also a property of every object.
  const effort = menuOf(page).getByRole("radio", { name: "constructor", exact: true });
  const speed = speedOf(page, say).getByRole("radio", { name: "Quiet", exact: true });
  assert.deepEqual([await effort.count(), await speed.count()], [1, 1]);
  await effort.click();
  await shown(effort.locator("svg.lucide-check"));
  await speed.click();
  await shown(speedOf(page, say).getByRole("radio", { name: "Quiet", exact: true, checked: true }));
  await page.screenshot({ path: join(shots, `${name}-traits.png`) });
  assert.deepEqual(await cutAtStart(page), []);
  assert.deepEqual(await untoldItems(page), []);
  const low = say("settings.providers.effort.low");
  await menuOf(page).getByRole("radio", { name: low }).click();
  const label = pickerOf(page).getByText(low, { exact: true });
  await shown(label);
  await page.screenshot({ path: join(shots, `${name}-low.png`) });
  assert.equal(await label.evaluate((part) => part.clientWidth >= part.scrollWidth), true);
  assert.equal(await label.getAttribute("title"), low);
}

/** Kestrel's turn on the agent Maya picked: the line, the picker's menu, and the picks in it. */
async function previewIn(page: Page, say: Say, name: string): Promise<void> {
  await openScreen(page, "workspace/kestrel/agent");
  await shown(lineOf(page).getByText(say("feed.agentChanged")));
  await shown(lineOf(page).getByText(say("composer.ownCodex")));
  await shown(pickerOf(page).getByText("gpt-6.2-astra"));
  const names = pickerOf(page).locator(".truncate");
  assert.deepEqual(
    await names.evaluateAll((parts) =>
      parts.filter((part) => part.scrollWidth > part.clientWidth).map((part) => part.textContent),
    ),
    [],
  );
  // Fast shows on the button as a bolt, with its words for a screen reader, and not as a word.
  await shown(pickerOf(page).getByText(say("composer.fastOn"), { exact: true }));
  const fast = say("settings.providers.speed.fast");
  assert.equal(await pickerOf(page).getByText(fast, { exact: true }).count(), 0);
  await page.screenshot({ path: join(shots, `${name}-line.png`) });
  await openPicker(page, say("composer.reasoning"));
  await shown(speedOf(page, say));
  await page.screenshot({ path: join(shots, `${name}-menu.png`) });
  // A menu taller than the room over the picker scrolls there, and never moves beside it.
  assert.deepEqual(await menuPlace(page), { inPane: true, overBrowser: false });
  assert.deepEqual(await menuOverBox(page), { asWide: true, over: true });
  assert.deepEqual(await columns(page), { beside: true, speedUnder: true });
  // Maya's usual choices show whole at either width. The two long names are cut at their end.
  assert.deepEqual(await cutItems(page), [LONG_ACCOUNT.name, WIDE]);
  assert.deepEqual(await cutAtStart(page), []);
  assert.deepEqual(await untoldItems(page), []);
  // Codex's own model has one row, which its note tells, and no second one named after Codex.
  const models = page.locator("[data-part=agent-popup] [data-part=agent-models]");
  const pointer = models.getByRole("option", { name: say("settings.providers.modelDefault") });
  assert.equal(await pointer.count(), 0);
  assert.equal(await buttonInSight(page), true);
  await shown(
    models.getByRole("option", {
      name: `GPT-6.2-Sol ${say("composer.ownModel")}`,
      exact: true,
    }),
  );
  // The person's own Codex takes its own model, and keeps the reasoning and speed picked.
  await menuOf(page)
    .getByRole("option", { name: say("composer.ownCodex"), exact: true })
    .click();
  const own = pickerOf(page).getByText(say("composer.ownCodex"));
  await shown(own);
  // The button and the ticked row name the model Codex runs by itself.
  await shown(pickerOf(page).getByText("GPT-6.2-Sol", { exact: true }));
  const ticked = models.getByRole("option", { name: "GPT-6.2-Sol", selected: true });
  assert.equal(await ticked.count(), 1);
  assert.equal(await pickerOf(page).getByText("gpt-6.2-astra").count(), 0);
  await shown(pickerOf(page).getByText(say("settings.providers.effort.high")));
  await menuOf(page)
    .getByRole("radio", { name: say("settings.providers.effort.low") })
    .click();
  await shown(pickerOf(page).getByText(say("settings.providers.effort.low")));
  await pickByKeys(page, say);
  await pickBare(page, say, name);
  await pickSlow(page, say, name);
  await pickWide(page, say, name);
  await pressDone(page, say);
}

async function previewsIn(language: Language, appearance: Appearance): Promise<void> {
  const say = messagesOf(language);
  const app = await startApp(freshFolder(`agent-picker-${language}-${appearance}`), {
    language,
    appearance,
  });
  try {
    for (const size of SIZES) {
      await setPageSize(app.page, size);
      await previewIn(app.page, say, `${language}-${appearance}-${size.width}`);
    }
  } finally {
    await app.close();
  }
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `the agent picker and its feed line pass the design review in ${language}, ${appearance}`,
    LIMIT,
    () => previewsIn(language, appearance),
  );

/** The account each run of the application the page shows used, by id, from its record. */
const accountsUsed = async (page: Page) =>
  (await runsShown(page)).map(
    (run) => run.events.find((event) => event.kind === "agentUsed")?.account,
  );

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, an account picked while a turn works runs the next turn, and the feed says so`,
    LIMIT,
    async () => {
      if (WORK === undefined) throw new Error("The preview has no Work account");
      const userData = freshFolder(`agent-picker-live-${language}`);
      mkdirSync(join(userData, "codex-accounts", WORK.id, "home"), {
        recursive: true,
        mode: 0o700,
      });
      // Every turn opens the job, then works until it is stopped. The second one's stop lands on
      // the test's cue, so its pressed Stop stays while the picker is measured.
      const calls = firstTurnCalls(forms.pageUrl("greenhouse")).slice(0, 1);
      const lands = join(userData, "stop-lands");
      const turns = [
        { calls, waits: true },
        { calls, waits: true, stopsWhen: lands },
      ];
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
      const app = await startApp(userData, {
        language,
        appearance,
        codexAccounts: [{ id: WORK.id, name: WORK.name }],
      });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, forms.pageUrl("employer"));
        const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
        await shown(stop, { timeout: STEP_MS });
        await openPicker(page, say("composer.account"));
        // The menu is as wide as the message box, so it stays in the pane beside the sidebar too.
        assert.deepEqual(await menuPlace(page), { inPane: true, overBrowser: false });
        await shown(menuOf(page).getByText(say("composer.nextTurn")));
        // The test app has no Codex, so the account's models cannot be read.
        await shown(menuOf(page).getByText(say("composer.codexMissing")), { timeout: STEP_MS });
        // With no model read there is no level to pick, so no heading stands over an empty column.
        const reasoning = menuOf(page).getByText(say("composer.reasoning"), { exact: true });
        assert.equal(await reasoning.count(), 0);
        await page.screenshot({ path: join(shots, `live-${language}-menu.png`) });
        await menuOf(page).getByRole("option", { name: WORK.name }).click();
        await shown(pickerOf(page).getByText(WORK.name, { exact: true }));
        await pressDone(page, say);
        // The turn at work keeps the agent it started with.
        assert.equal(await lineOf(page).count(), 0);
        await stop.click();
        await shown(stopNote(page, say), { timeout: STEP_MS });
        await send(page, say, say("composer.ownCodex"));
        await shown(lineOf(page).getByText(WORK.name, { exact: true }), { timeout: STEP_MS });
        await page.screenshot({ path: join(shots, `live-${language}-line.png`) });
        assert.deepEqual(await accountsUsed(page), [null, WORK.id]);
        // At the smallest window, with Queue beside a pressed Stop, the picker has the least
        // room. Its menu stays in the pane, clear of the browser, whose view covers what lies
        // under it. The page is sized last, because a picture of this window taken after it shows
        // a frame from before.
        const box = page.getByRole("textbox", { name: say("composer.label") });
        await setPageSize(page, SIZES[1]);
        await stop.click();
        await box.fill(say("composer.ownCodex"));
        await shown(page.getByRole("button", { name: say("composer.queue") }));
        assert.equal(await stoppingOf(page, say).isDisabled(), true);
        await openPicker(page, say("composer.account"));
        assert.deepEqual(await menuPlace(page), { inPane: true, overBrowser: false });
        await pressDone(page, say);
        await box.fill("");
        writeFileSync(lands, "");
        await shown(stopNote(page, say).nth(1), { timeout: STEP_MS });
      } finally {
        // A test that failed before its cue leaves no stop held.
        writeFileSync(lands, "");
        await app.close();
      }
    },
  );

void test("in ar, a Codex account named Codex is announced once", LIMIT, async () => {
  if (WORK === undefined) throw new Error("The preview has no Work account");
  const say = messagesOf("ar");
  const name = say("settings.providers.names.codex");
  const userData = freshFolder("agent-same-name-ar");
  mkdirSync(join(userData, "codex-accounts", WORK.id, "home"), { recursive: true, mode: 0o700 });
  const calls = firstTurnCalls(forms.pageUrl("greenhouse")).slice(0, 1);
  writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns: [{ calls, waits: true }] }));
  const app = await startApp(userData, {
    language: "ar",
    appearance: "light",
    codexAccounts: [{ id: WORK.id, name }],
    codexAccount: WORK.id,
  });
  try {
    await send(app.page, say, forms.pageUrl("employer"));
    const button = pickerOf(app.page);
    await shown(button.locator("bdi").filter({ hasText: name }));
    assert.equal(await button.locator("bdi").first().textContent(), name);
    const label = (await button.ariaSnapshot()).split("\n")[0] ?? "";
    assert.equal(label.split(name).length - 1, 1, label);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
