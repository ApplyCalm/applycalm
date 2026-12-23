// A message no turn has read yet (docs/T3_FEATURES.md §3), through the real app with the scripted
// stand-in for the agent, in English and in Arabic: its mark, a change of its words in the message
// box, its removal, a restart, and a change the agent did not wait for. It keeps pictures in
// apps/desktop/dist/e2e/queued-messages.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts queued-messages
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
import { firstTurnCalls, send, siteCard, toldData } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, "..", "..", "dist", "e2e", "queued-messages");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const WORDS = {
  en: {
    first: "Lead with the map work.",
    changed: "Lead with the map work at Lumen Atlas.",
    second: "I can start in March.",
    draft: "One more thing about the",
  },
  ar: {
    first: "ابدأ بعمل الخرائط.",
    changed: "ابدأ بعمل الخرائط في لومن أطلس.",
    second: "أستطيع البدء في مارس.",
    draft: "هناك أمر آخر عن",
  },
} as const;

const Told = Schema.Struct({ messages: Schema.Array(Schema.String) });
const readData = Schema.decodeUnknownSync(Schema.fromJsonString(Told));
/** The person's messages each turn was told, the first turn first. */
const told = (userData: string) => toldData(userData).map((data) => readData(data).messages);

/** The box, whatever it holds: a new message or a change to a queued one. */
const box = (page: Page) => page.locator("#composer");
/** The feed's entry of the message `text`. */
const entry = (page: Page, text: string) =>
  page
    .locator("[data-part=feed] li")
    .filter({ has: page.locator('[data-from="person"]').getByText(text, { exact: true }) });

/** Sends `text`, and waits for the feed to show it with the mark of a message not read yet. */
async function queue(page: Page, say: Say, text: string): Promise<void> {
  await send(page, say, text);
  await shown(entry(page, text).getByText(say("feed.unread"), { exact: true }), {
    timeout: STEP_MS,
  });
}

const pencil = (page: Page, say: Say, text: string) =>
  entry(page, text).getByRole("button", { name: say("feed.editQueued") });

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const) {
    const at = `${language}-${appearance}`;
    const words = WORDS[language];
    const say = messagesOf(language);

    void test(
      `in ${at}, a queued message says it is unread, can be changed and removed, and survives a restart until a turn reads it`,
      LIMIT,
      async () => {
        const userData = freshFolder(`queued-messages-${at}`);
        writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
        const first = await startApp(userData, { language, appearance });
        let route = "";
        try {
          const { page } = first;
          await send(page, say, LINK);
          await siteCard(page, say, FORM);
          await queue(page, say, words.first);
          await queue(page, say, words.second);
          await page.screenshot({ path: join(shots, `${at}-queued.png`) });
          // The change opens over what the person was writing, which comes back after.
          await box(page).fill(words.draft);
          await pencil(page, say, words.first).click();
          await shown(entry(page, words.first).getByText(say("feed.editingQueued")));
          assert.equal(await box(page).inputValue(), words.first);
          assert.equal(await box(page).evaluate((field) => field === document.activeElement), true);
          await box(page).fill(words.changed);
          const update = page.getByRole("button", { name: say("composer.update") });
          await shown(update);
          assert.equal(await pencil(page, say, words.second).isDisabled(), true);
          await page.screenshot({ path: join(shots, `${at}-editing.png`) });
          await update.click();
          await shown(entry(page, words.changed).getByText(say("feed.unread")));
          assert.equal(await box(page).inputValue(), words.draft);
          await entry(page, words.second)
            .getByRole("button", { name: say("feed.removeQueued") })
            .click();
          await shown(entry(page, words.second), { state: "detached", timeout: STEP_MS });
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
          await shown(entry(page, words.changed).getByText(say("feed.unread")), {
            timeout: STEP_MS,
          });
          const card = await siteCard(page, say, FORM);
          await card.getByRole("button", { name: say("site.reject") }).click();
          await shown(page.getByText(say("site.refused"), { exact: true }), { timeout: STEP_MS });
          await shown(page.locator("[data-part=queued]"), { state: "detached", timeout: STEP_MS });
          await siteCard(page, say, FORM);
          await shown(entry(page, words.changed));
          // The turn is over, and its message stays read.
          assert.equal(await page.locator("[data-part=queued]").count(), 0);
          assert.deepEqual(told(userData), [[], [words.changed]]);
        } finally {
          await again.close();
        }
      },
    );

    void test(
      `in ${at}, a change to a message the agent read meanwhile comes back to the box with a line that says so`,
      LIMIT,
      async () => {
        const userData = freshFolder(`queued-messages-late-${at}`);
        writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
        const app = await startApp(userData, { language, appearance });
        try {
          const { page } = app;
          await send(page, say, LINK);
          const card = await siteCard(page, say, FORM);
          await queue(page, say, words.first);
          await box(page).fill(words.draft);
          await pencil(page, say, words.first).click();
          await shown(entry(page, words.first).getByText(say("feed.editingQueued")));
          await box(page).fill(words.changed);
          await card.getByRole("button", { name: say("site.reject") }).click();
          await shown(page.getByText(say("composer.alreadyRead"), { exact: true }), {
            timeout: STEP_MS,
          });
          assert.equal(await box(page).inputValue(), `${words.draft}\n\n${words.changed}`);
          assert.equal(await page.locator("[data-part=queued]").count(), 0);
          await page.screenshot({ path: join(shots, `${at}-late.png`) });
          await shown(page.getByText(say("site.refused"), { exact: true }), { timeout: STEP_MS });
          await siteCard(page, say, FORM);
          assert.deepEqual(told(userData), [[], [words.first]]);
        } finally {
          await app.close();
        }
      },
    );
  }

void test("the app never came to the front while the tests ran", neverInFront);
