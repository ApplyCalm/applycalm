// Where the list of messages put aside opens, and where the keys go when one comes back, through
// the real app with the scripted stand-in for the agent. The list stands on the message box while
// a question waits, whose card has an answer box of its own, and a message that comes back late
// takes no keys from another application. Pictures go to apps/desktop/dist/e2e/message-stash-place.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts message-stash-place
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
import { boxReads, openNew } from "./draft-steps.ts";
import { toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { appWith } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { ASK_TURN, WHY } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/message-stash-place");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const FORM = forms.pageUrl("greenhouse");
const WORDS = { en: "Lead with the map work.", ar: "ابدأ بعمل الخرائط." } as const;
const PUT = "ControlOrMeta+s";
const menu = (page: Page) => page.locator("[data-part=stash-menu]");

/** How the open list stands to the message box: the gap between them, and both widths. */
const placeOf = (page: Page) =>
  page.evaluate(() => {
    const [list, box] = [
      document.querySelector("[data-part=stash-menu]"),
      document.getElementById("composer")?.closest("form"),
    ].map((part) => part?.getBoundingClientRect());
    if (list === undefined || box === undefined) throw new Error("No list stands over the box");
    return {
      gap: Math.round(box.top - list.bottom),
      widths: [list.width, box.width].map(Math.round),
    };
  });

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, the list opens on the message box while a question waits, open or folded`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [ASK_TURN]);
      const { page, close } = await appWith(`message-stash-place-${language}`, language, turns);
      const say = messagesOf(language);
      try {
        await toFill(page, say, FORM);
        const card = page.locator("article").filter({ hasText: WHY });
        await shown(card.getByRole("textbox"), { timeout: STEP_MS });
        await untilEnded(page, "ended");
        await page.locator("#composer").fill(WORDS[language]);
        for (const state of ["open", "folded"]) {
          if (state === "folded") {
            await card.getByRole("heading").getByRole("button").click();
            await shown(card.getByRole("textbox"), { state: "hidden", timeout: STEP_MS });
          }
          await page.locator("[data-part=stash]").click();
          await shown(menu(page), { timeout: STEP_MS });
          const { gap, widths } = await placeOf(page);
          assert.equal(gap, 4, `the list stands on the box, with the card ${state}`);
          assert.equal(widths[0], widths[1]);
          await page.screenshot({ path: join(shots, `${language}-${state}.png`) });
          await page.keyboard.press("Escape");
          await shown(menu(page), { state: "detached", timeout: STEP_MS });
        }
      } finally {
        await close();
      }
    },
  );

void test(
  "a message that comes back late takes no keys from another application",
  LIMIT,
  async () => {
    const userData = freshFolder("message-stash-late");
    const turns = [{ calls: firstTurnCalls(FORM) }];
    writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
    const main = join(import.meta.dirname, "hold-drop-main.ts");
    const settings = { language: "en", appearance: "light" } as const;
    const { page, close } = await startApp(userData, settings, { main });
    const say = messagesOf("en");
    try {
      await send(page, say, forms.pageUrl("employer"));
      await siteCard(page, say, FORM);
      const id = shownId(page);
      const box = page.locator("#composer");
      await box.fill(WORDS.en);
      await box.press(PUT);
      await boxReads(page, "");
      await box.press(PUT);
      await boxReads(page, WORDS.en);
      await openNew(page, say);
      await boxReads(page, "");
      const row = page.locator(`[data-part=sidebar] a[href$="workspace/${id}"]`).first();
      await row.focus();
      // The list is asked for until the message is out of it, and once more, after which the page has
      // the late answer too.
      await page.evaluate(async (application) => {
        console.log("let-go");
        while ((await window.applycalm.stashedMessages(application)).length > 0);
        await window.applycalm.stashedMessages(application);
        await new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)));
      }, id);
      assert.equal(await row.evaluate((link) => link === document.activeElement), true);
    } finally {
      await close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
