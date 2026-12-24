// Up and Down in the message box, which bring back what the person sent in the application
// (docs/T3_FEATURES.md §3), through the real app with the scripted stand-in for the agent, by keys
// alone in English and in Arabic. It keeps pictures in apps/desktop/dist/e2e/message-recall.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts message-recall
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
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
import { boxOf, boxReads, openNew, openRow } from "./draft-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/message-recall");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const WORDS = {
  en: { first: "Lead with the map work.", lines: "I can start in March.\nOr in April." },
  ar: { first: "ابدأ بعمل الخرائط.", lines: "أستطيع البدء في مارس.\nأو في أبريل." },
} as const;

/** Presses `key`, after which the box reads `text` with the caret after its last word. */
async function goes(page: Page, key: "ArrowUp" | "ArrowDown", text: string): Promise<void> {
  await page.keyboard.press(key);
  await boxReads(page, text);
}
const caret = (page: Page) =>
  page
    .locator("#composer")
    .evaluate((field) => (field instanceof HTMLTextAreaElement ? field.selectionStart : -1));

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const) {
    const at = `${language}-${appearance}`;
    const { first, lines } = WORDS[language];
    const say = messagesOf(language);

    void test(
      `in ${at}, Up brings back what the person sent here, and Down comes forward to an empty box`,
      LIMIT,
      async () => {
        const userData = freshFolder(`message-recall-${at}`);
        const turns = [{ calls: firstTurnCalls(FORM) }];
        writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
        const { page, close } = await startApp(userData, { language, appearance });
        try {
          await send(page, say, LINK);
          await siteCard(page, say, FORM);
          const box = boxOf(page, say);
          for (const text of [first, lines]) {
            await box.fill(text);
            await box.press("Enter");
            await boxReads(page, "");
          }
          await goes(page, "ArrowUp", lines);
          assert.equal(await caret(page), lines.length);
          await page.screenshot({ path: join(shots, `${at}-back.png`) });
          // The caret goes up the message's own lines before the message before it comes.
          await goes(page, "ArrowUp", lines);
          assert.ok((await caret(page)) < lines.indexOf("\n") + 1);
          await goes(page, "ArrowUp", first);
          await goes(page, "ArrowUp", first);
          await goes(page, "ArrowDown", lines);
          await goes(page, "ArrowDown", "");
          await goes(page, "ArrowDown", "");
          // Words of their own, and a recalled message once they change it, are never replaced.
          await box.fill("x");
          await goes(page, "ArrowUp", "x");
          await box.fill("");
          await goes(page, "ArrowUp", lines);
          await page.keyboard.type("!");
          await goes(page, "ArrowDown", `${lines}!`);
          // Changed back to what it was, it is still their own, so Down leaves it.
          await page.keyboard.press("Backspace");
          await goes(page, "ArrowDown", lines);
          await page.keyboard.type("!");
          await boxReads(page, `${lines}!`);
          await page.keyboard.press("ArrowUp");
          await goes(page, "ArrowUp", `${lines}!`);
          // New application has nothing to bring back, and this application's box keeps its draft.
          const id = shownId(page);
          await openNew(page, say);
          await boxReads(page, "");
          await box.focus();
          await goes(page, "ArrowUp", "");
          await openRow(page, id);
          await boxReads(page, `${lines}!`);
          await shown(page.locator("[data-part=feed]"), { timeout: STEP_MS });
        } finally {
          await close();
        }
      },
    );
  }

void test("the app never came to the front while the tests ran", neverInFront);
