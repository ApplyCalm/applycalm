// A reply of the agent's quoted in the message box (docs/T3_FEATURES.md §3), through the real app
// with the scripted stand-in for the agent, in English and in Arabic: the whole reply, the part the
// person selected, by keys alone, into a queued message being changed, and what the next turn is
// told. It keeps pictures in apps/desktop/dist/e2e/quote-message.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts quote-message
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { Locator, Page } from "playwright-core";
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
import { boxReads } from "./draft-steps.ts";
import { firstTurnCalls, send, siteCard, toldData } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/quote-message");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const WORDS = {
  en: {
    reply: "The form asks for a cover letter. It also asks when you can start.",
    part: "when you can start",
    comment: "Write a short one about the map work.",
    second: "In March.",
  },
  ar: {
    reply: "يطلب النموذج خطاب تقديم. ويسأل أيضًا متى يمكنك البدء.",
    part: "متى يمكنك البدء",
    comment: "اكتب خطابًا قصيرًا عن عمل الخرائط.",
    second: "في مارس.",
  },
} as const;

const Told = Schema.Struct({ messages: Schema.Array(Schema.String) });
const readData = Schema.decodeUnknownSync(Schema.fromJsonString(Told));

const box = (page: Page) => page.locator("#composer");
const feed = (page: Page) => page.locator("[data-part=feed]");
const reply = (page: Page, text: string) => page.locator("p").getByText(text, { exact: true });
/** The reply's row in the feed. The person's message that quotes the reply holds its words too. */
const row = (page: Page, text: string) =>
  feed(page)
    .locator("li")
    .filter({ has: reply(page, text), hasNot: page.locator('[data-from="person"]') });
const button = (page: Page, say: Say, text: string) =>
  row(page, text).getByRole("button", { name: say("feed.quoteMessage") });
/** How far the middles of the two buttons under a reply stand apart, which a press needs 24 px of. */
async function apart(page: Page, say: Say, text: string): Promise<number> {
  const copy = row(page, text).getByRole("button", { name: say("feed.copyMessage") });
  const [one, other] = [await copy.boundingBox(), await button(page, say, text).boundingBox()];
  if (one === null || other === null) throw new Error("The reply shows no buttons");
  return Math.abs(one.x + one.width / 2 - other.x - other.width / 2);
}
const colourOf = (words: Locator) => words.evaluate((element) => getComputedStyle(element).color);
/** A message that waits reads in the colour of the agent's words, over quotes in a muted one. */
async function standsOut(mine: Locator, text: string, agent: Locator): Promise<void> {
  const own = await colourOf(mine.getByText(text, { exact: true }));
  assert.equal(own, await colourOf(agent));
  assert.notEqual(own, await colourOf(mine.locator("blockquote").first()));
}
const inBox = (page: Page) =>
  box(page).evaluate((field) =>
    field instanceof HTMLTextAreaElement
      ? {
          focused: field === document.activeElement,
          atEnd: field.selectionStart === field.value.length,
        }
      : undefined,
  );

/** Selects `part` of the reply, as a drag of the mouse over it leaves it. */
const select = (page: Page, text: string, part: string) =>
  reply(page, text).evaluate((element, words) => {
    const node = element.firstChild;
    const at = element.textContent.indexOf(words);
    if (node === null || at === -1) throw new Error("No such words");
    document.getSelection()?.setBaseAndExtent(node, at, node, at + words.length);
  }, part);

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const) {
    const at = `${language}-${appearance}`;
    const words = WORDS[language];
    const say = messagesOf(language);

    void test(
      `in ${at}, a reply goes into the box as a quote, and the agent gets it with the comment`,
      LIMIT,
      async () => {
        const userData = freshFolder(`quote-message-${at}`);
        const turns = [{ calls: firstTurnCalls(FORM), says: words.reply }];
        writeFileSync(
          fakeHarnessFile(userData),
          JSON.stringify({ turns: [...turns, { calls: firstTurnCalls(FORM) }] }),
        );
        const { page, close } = await startApp(userData, { language, appearance });
        try {
          await send(page, say, LINK);
          await siteCard(page, say, FORM);
          await shown(reply(page, words.reply), { timeout: STEP_MS });
          await reply(page, words.reply).hover();
          await page.screenshot({ path: join(shots, `${at}-button.png`) });
          assert.ok((await apart(page, say, words.reply)) >= 24);
          await button(page, say, words.reply).click();
          await boxReads(page, `> ${words.reply}\n\n`);
          assert.deepEqual(await inBox(page), { focused: true, atEnd: true });
          await box(page).pressSequentially(words.comment);
          // The part the person selected, under what they have written.
          await select(page, words.reply, words.part);
          await reply(page, words.reply).hover();
          await button(page, say, words.reply).click();
          const both = `> ${words.reply}\n\n${words.comment}\n\n> ${words.part}\n\n`;
          await boxReads(page, both);
          await box(page).pressSequentially(words.second);
          await page.screenshot({ path: join(shots, `${at}-box.png`) });
          await box(page).press("Enter");
          const mine = feed(page).locator('li:has([data-from="person"])').last();
          await shown(mine.getByText(words.second, { exact: true }), { timeout: STEP_MS });
          assert.deepEqual(await mine.locator("blockquote").allInnerTexts(), [
            words.reply,
            words.part,
          ]);
          await page.screenshot({ path: join(shots, `${at}-sent.png`) });
          await standsOut(mine, words.second, row(page, words.reply).locator("p").first());
          // By keys alone, into the queued message while the person changes it.
          await mine.getByRole("button", { name: say("feed.editQueued") }).click();
          await boxReads(page, `${both}${words.second}`);
          await page.evaluate(() => document.getSelection()?.removeAllRanges());
          await row(page, words.reply)
            .getByRole("button", { name: say("feed.copyMessage") })
            .focus();
          await page.keyboard.press("Tab");
          await page.keyboard.press("Enter");
          await boxReads(page, `${both}${words.second}\n\n> ${words.reply}\n\n`);
          await page.getByRole("button", { name: say("composer.update") }).click();
          await boxReads(page, "");
          const card = await siteCard(page, say, FORM);
          await card.getByRole("button", { name: say("site.reject") }).click();
          await shown(page.locator("[data-part=queued]"), { state: "detached", timeout: STEP_MS });
          await siteCard(page, say, FORM);
          assert.deepEqual(
            toldData(userData).map((data) => readData(data).messages),
            [[], [`${both}${words.second}\n\n> ${words.reply}`]],
          );
        } finally {
          await close();
        }
      },
    );
  }

void test("the app never came to the front while the tests ran", neverInFront);
