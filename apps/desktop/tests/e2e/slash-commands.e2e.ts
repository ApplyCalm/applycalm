// The message box's "/" menu and its /clear (docs/T3_FEATURES.md §3), through the real app with the
// scripted stand-in for the agent, in English and in Arabic: the menu by keyboard, mouse and screen
// reader, what the turn after a /clear is told, and the feed after a restart. It keeps pictures in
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
const NAMED = { en: "Orchard Lane, garden planner engineer", ar: "أورتشارد لين، مهندس حدائق" };
const AGAIN = { en: "Birch Mill, support engineer", ar: "بيرش ميل، مهندس دعم" };

const Told = Schema.Struct({ messages: Schema.Array(Schema.String) });
const readData = Schema.decodeUnknownSync(Schema.fromJsonString(Told));
/** The person's messages each turn was told, the first turn first. */
const told = (userData: string) => toldData(userData).map((data) => readData(data).messages);

const box = (page: Page) => page.locator("#composer");
const menu = (page: Page, say: Say) =>
  page.getByRole("listbox", { name: say("composer.commands") });
const clearOption = (page: Page, say: Say) =>
  menu(page, say).getByRole("option", { name: "/clear" });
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
  assert.equal(await box(page).getAttribute("aria-activedescendant"), "composer-commands-clear");
  assert.equal(await box(page).getAttribute("aria-controls"), "composer-commands");
  assert.equal(await clearOption(page, say).getAttribute("aria-selected"), "true");
  await box(page).press("ArrowDown");
  assert.equal(await box(page).getAttribute("aria-activedescendant"), "composer-commands-side");
  await box(page).press("ArrowDown");
  assert.equal(await clearOption(page, say).getAttribute("aria-selected"), "true");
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

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const) {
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
          await box(page).press("/");
          await shown(clearOption(page, say));
          await page.screenshot({ path: join(shots, `${at}-menu.png`) });
          await box(page).press("Enter");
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
        await send(page, say, NAMED[language]);
        await shown(retry, { timeout: STEP_MS });
        await box(page).fill("/clear");
        await box(page).press("Enter");
        await shown(feed.getByText(say("feed.clearedSearch")), { timeout: STEP_MS });
        assert.equal(await retry.count(), 0);
        await page.screenshot({ path: join(shots, `${language}-search-cleared.png`) });
        await send(page, say, AGAIN[language]);
        await shown(retry, { timeout: STEP_MS });
        assert.equal(await feed.getByText(say("feed.clearedSearch")).count(), 0);
        // A later message is for the turn that reads the posting, and no search is told it.
        await send(page, say, WORDS[language].after);
        await shown(feed.getByText(WORDS[language].after, { exact: true }), { timeout: STEP_MS });
        await retry.click();
        await shown(feed.getByText(say("run.ended.noPage")).nth(1), { timeout: STEP_MS });
        assert.deepEqual(toldData(app.userData), [
          JSON.stringify({ words: NAMED[language] }),
          JSON.stringify({ words: AGAIN[language] }),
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
