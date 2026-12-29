// The message box's "/" menu, its /clear and its /model (docs/T3_FEATURES.md §3), through the real app with the
// scripted stand-in for the agent, in English and in Arabic: the menu by keyboard, mouse and screen
// reader, what the turn after a /clear is told, and the feed after a restart. /model opens the agent
// menu from any line and gives the keys back. It keeps pictures in
// apps/desktop/dist/e2e/slash-commands.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts slash-commands
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { firstTurnCalls, follows, send, siteCard, toldData } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, "..", "..", "dist", "e2e", "slash-commands");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
// A job board's result, which no turn opens.
const BOARD = "https://jobs.example.com/orchard-lane/garden-planner";
const WORDS = {
  en: { before: "Lead with the map work.", after: "I can start in March.", path: "/usr/maps" },
  ar: { before: "ابدأ بعمل الخرائط.", after: "أستطيع البدء في مارس.", path: "/خرائط/لومن" },
} as const;

const DRAFT = "Clearly label the salary as annual.";
const NAMED = "Orchard Lane, garden planner engineer";
const AGAIN = "Birch Mill, support engineer";

const Told = Schema.Struct({ messages: Schema.Array(Schema.String) });
const readData = Schema.decodeUnknownSync(Schema.fromJsonString(Told));
/** The person's messages each turn was told, the first turn first. */
const told = (userData: string) => toldData(userData).map((data) => readData(data).messages);

const box = (page: Page) => page.locator("#composer");
const menu = (page: Page, say: Say) =>
  page.getByRole("listbox", { name: say("composer.commands") });
const clearOption = (page: Page, say: Say) =>
  menu(page, say).getByRole("option", { name: "/clear" });
const modelOption = (page: Page, say: Say) =>
  menu(page, say).getByRole("option", { name: "/model" });
const agentMenu = (page: Page) => page.locator("[data-part=agent-popup]");
const line = (page: Page, say: Say) =>
  page.locator("[data-part=feed]").getByText(say("feed.cleared"));
/** The popup with no command to pick, which says why. */
const says = (page: Page, text: string) => page.locator("[data-part=commands]").getByText(text);
const gone = { state: "detached", timeout: STEP_MS } as const;

/** Refuses the site, and waits for the next turn to ask about the form again. */
async function anotherTurn(page: Page, say: Say, turns: number, userData: string): Promise<void> {
  const card = await siteCard(page, say, FORM);
  await card.getByRole("button", { name: say("site.reject") }).click();
  await shown(page.getByText(say("site.refused"), { exact: true }).nth(turns - 2), {
    timeout: STEP_MS,
  });
  await siteCard(page, say, FORM);
  assert.equal(told(userData).length, turns);
}

/** The menu by keys alone, and what a screen reader hears of it. */
async function worksByKeys(page: Page, say: Say, path: string): Promise<void> {
  await box(page).fill("");
  await box(page).press("/");
  await shown(clearOption(page, say));
  assert.equal(await box(page).getAttribute("aria-controls"), "composer-commands");
  // T3 Code's order, which has /model first and goes round.
  for (const name of ["model", "clear", "side", "model"]) {
    const active = await box(page).getAttribute("aria-activedescendant");
    assert.equal(active, `composer-commands-${name}`);
    await box(page).press("ArrowDown");
  }
  assert.equal(await clearOption(page, say).getAttribute("aria-selected"), "true");
  // Back from elsewhere, the first row is in hand again.
  await box(page).evaluate((field) => {
    if (field instanceof HTMLElement) field.blur();
  });
  await shown(menu(page, say), gone);
  await box(page).focus();
  await shown(modelOption(page, say));
  assert.equal(await modelOption(page, say).getAttribute("aria-selected"), "true");
  assert.equal(await box(page).evaluate((field) => field === document.activeElement), true);
  await box(page).press("Escape");
  await shown(menu(page, say), gone);
  assert.equal(await box(page).inputValue(), "/");
  await box(page).press("c");
  assert.equal(await menu(page, say).count(), 0);
  // A new word opens it again.
  await box(page).fill("");
  await box(page).fill("/zzz");
  await shown(says(page, say("composer.noCommand")));
  await box(page).fill(path);
  await shown(page.locator("[data-part=commands]"), gone);
  await box(page).fill("");
}

/** Where the box's caret stands, and whether the box has the keys. */
const caretIn = (page: Page) =>
  box(page).evaluate((field) => ({
    focused: field === document.activeElement,
    at: field instanceof HTMLTextAreaElement ? field.selectionStart : undefined,
  }));

/** Closes the agent menu, and finds the keys back in the box at `at`. */
async function backInBox(page: Page, at: number): Promise<void> {
  await shown(agentMenu(page));
  await page.keyboard.press("Escape");
  await shown(agentMenu(page), gone);
  assert.deepEqual(await caretIn(page), { focused: true, at });
}

/** A slash after other words, which opens the menu only for a command the person types there. */
async function slashInWords(page: Page, say: Say, before: string): Promise<void> {
  const popup = page.locator("[data-part=commands]");
  await box(page).fill(before);
  await box(page).pressSequentially(" /cl");
  assert.equal(await popup.count(), 0);
  // Escape holds for the word, also once it was no command for a moment.
  await box(page).fill(before);
  await box(page).pressSequentially(" /m");
  await shown(menu(page, say));
  await box(page).press("Escape");
  await box(page).press("x");
  await box(page).press("Backspace");
  assert.equal(await popup.count(), 0);
  // The caret that comes back to a slash opens nothing.
  await box(page).press("ArrowLeft");
  await box(page).press("ArrowRight");
  await box(page).fill(`${before} /mo`);
  await box(page).press("ArrowLeft");
  assert.equal(await popup.count(), 0);
  // A unit is no command, and the whole word is.
  await box(page).fill("6,000 SAR");
  await box(page).pressSequentially(" /mo");
  assert.equal(await popup.count(), 0);
  await box(page).press("d");
  await shown(modelOption(page, say));
}

/** /model in the middle of a message, which keeps its words, and then as the whole message. */
async function modelByCommand(page: Page, say: Say, shot: string): Promise<void> {
  const { before, after: rest } = WORDS[shot.startsWith("ar") ? "ar" : "en"];
  await box(page).fill(`${before} ${rest}`);
  await box(page).evaluate((field, at) => {
    if (field instanceof HTMLTextAreaElement) field.setSelectionRange(at, at);
  }, before.length);
  await box(page).pressSequentially(" /mo");
  await shown(modelOption(page, say));
  assert.equal(await menu(page, say).getByRole("option").count(), 1);
  await page.screenshot({ path: join(shots, `${shot}-model-inside.png`) });
  await box(page).press("Enter");
  await shown(agentMenu(page));
  await page.screenshot({ path: join(shots, `${shot}-model-open.png`) });
  assert.equal(await box(page).inputValue(), `${before} ${rest}`);
  await backInBox(page, before.length + 1);
  await slashInWords(page, say, before);
  // Past the word the menu is closed, and the command is still no message.
  await box(page).fill("/model ");
  await box(page).press("Enter");
  await backInBox(page, 0);
  assert.equal(await box(page).inputValue(), "");
}

/** The menu shows /clear, which the arrow reaches and Enter picks. */
async function clearByKeys(page: Page, say: Say, shot: string): Promise<void> {
  await box(page).press("/");
  await shown(clearOption(page, say));
  await page.screenshot({ path: join(shots, `${shot}-menu.png`) });
  await box(page).press("ArrowDown");
  await box(page).press("Enter");
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, the box of a new application opens its agent menu by /model with the mouse`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await startApp(freshFolder(`slash-commands-new-${language}`), {
        language,
        appearance,
      });
      try {
        const { page } = app;
        await box(page).fill("/");
        await shown(modelOption(page, say));
        assert.equal(await menu(page, say).getByRole("option").count(), 1);
        await page.screenshot({ path: join(shots, `${language}-new-menu.png`) });
        await modelOption(page, say).click();
        await backInBox(page, 0);
        assert.equal(await box(page).inputValue(), "");
        // Opened by its button, the menu gives the keys back to the button.
        const button = page.locator("[data-part=agent-picker]");
        await button.click();
        await shown(agentMenu(page));
        await page.keyboard.press("Escape");
        await shown(agentMenu(page), gone);
        assert.equal(await button.evaluate((it) => it === document.activeElement), true);
      } finally {
        await app.close();
      }
    },
  );

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  const at = `${language}-${appearance}`;
  const words = WORDS[language];
  const say = messagesOf(language);

  void test(
    `in ${at}, /clear leaves the feed as it was and tells later turns only what came after it`,
    LIMIT,
    async () => {
      const userData = freshFolder(`slash-commands-${at}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
      const first = await startApp(userData, { language, appearance });
      let route = "";
      try {
        const { page } = first;
        await send(page, say, LINK);
        await siteCard(page, say, FORM);
        await send(page, say, words.before);
        await anotherTurn(page, say, 2, userData);
        await worksByKeys(page, say, words.path);
        await modelByCommand(page, say, at);
        await clearByKeys(page, say, at);
        await shown(line(page, say), { timeout: STEP_MS });
        assert.equal(await box(page).inputValue(), "");
        await shown(page.getByText(words.before, { exact: true }));
        assert.equal(await follows(page, words.before, say("feed.cleared")), true);
        // Nothing was said since, so the command says so and is never sent as a message.
        await box(page).fill("/clear");
        await shown(says(page, say("composer.nothingToClear")));
        await page.screenshot({ path: join(shots, `${at}-nothing.png`) });
        await box(page).press("Enter");
        await shown(says(page, say("composer.nothingToClear")));
        assert.equal(await box(page).inputValue(), "/clear");
        // It says so too when the caret stands past the word, as after a paste with a space.
        await box(page).fill("/clear ");
        await box(page).press("Enter");
        await shown(says(page, say("composer.nothingToClear")));
        await send(page, say, words.after);
        await shown(page.getByText(words.after, { exact: true }));
        await page.screenshot({ path: join(shots, `${at}-cleared.png`) });
        await anotherTurn(page, say, 3, userData);
        assert.deepEqual(told(userData), [[], [words.before], [words.after]]);
        assert.equal(await page.getByText("/clear", { exact: true }).count(), 0);
        route = page.url().slice(page.url().indexOf("#"));
      } finally {
        await first.close();
      }
      const again = await startApp(userData, { language, appearance });
      try {
        const { page } = again;
        await page.evaluate((hash) => {
          location.hash = hash;
        }, route);
        await shown(line(page, say), { timeout: STEP_MS });
        assert.equal(await follows(page, words.before, say("feed.cleared")), true);
        assert.equal(await follows(page, say("feed.cleared"), words.after), true);
        // The mouse picks it too, and the draft written after the slash stays in the box whole,
        // though it starts as the command's name does.
        await box(page).fill(DRAFT);
        await box(page).evaluate((field) => {
          if (field instanceof HTMLTextAreaElement) field.setSelectionRange(0, 0);
        });
        await box(page).press("/");
        await clearOption(page, say).click();
        await shown(line(page, say).nth(1), { timeout: STEP_MS });
        assert.equal(await box(page).inputValue(), DRAFT);
      } finally {
        await again.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a search whose words were cleared waits for new ones and never sends the old`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const search = { calls: [], finds: [[BOARD]], says: "NONE" };
      const app = await appWith(`slash-commands-search-${language}`, language, [search, search]);
      try {
        const { page } = app;
        const feed = page.locator("[data-part=feed]");
        const retry = feed.getByRole("button", { name: say("run.tryAgain") });
        await send(page, say, NAMED);
        await shown(retry, { timeout: STEP_MS });
        await box(page).fill("/clear");
        await box(page).press("Enter");
        await shown(feed.getByText(say("feed.clearedSearch")), { timeout: STEP_MS });
        assert.equal(await retry.count(), 0);
        await page.screenshot({ path: join(shots, `${language}-search-cleared.png`) });
        await send(page, say, AGAIN);
        await shown(retry, { timeout: STEP_MS });
        assert.equal(await feed.getByText(say("feed.clearedSearch")).count(), 0);
        // A later message is for the turn that reads the posting, and no search is told it.
        await send(page, say, WORDS[language].after);
        await shown(feed.getByText(WORDS[language].after, { exact: true }), { timeout: STEP_MS });
        await retry.click();
        await shown(feed.getByText(say("run.ended.noPage")).nth(1), { timeout: STEP_MS });
        assert.deepEqual(toldData(app.userData), [
          JSON.stringify({ words: NAMED }),
          JSON.stringify({ words: AGAIN }),
        ]);
        // The new words were read by their search, so they can be cleared too.
        await box(page).fill("/clear");
        await box(page).press("Enter");
        await shown(feed.getByText(say("feed.clearedSearch")), { timeout: STEP_MS });
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
