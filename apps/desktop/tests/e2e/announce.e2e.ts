// What a screen reader hears of an application while the person does something else (docs/
// T3_FEATURES.md §10, screen reader announcements), read from the live region on a whole made-up
// journey, and where the keyboard goes when a card loses the button it pressed. A person has to
// listen with VoiceOver and NVDA; no test here can. It keeps pictures of the setting in
// apps/desktop/dist/e2e/announce.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts announce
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
  openSettings,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { ANSWER, ANSWERED_TURN, ASK_TURN, WHY } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/announce");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** Keeps every text the live region is given, on the page's root, one to a line. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    let last = "";
    new MutationObserver(() => {
      const said = document.querySelector("[data-part=announcer]")?.textContent ?? "";
      if (said !== last && said !== "")
        root.setAttribute("data-said", `${root.getAttribute("data-said") ?? ""}${said.trim()}\n`);
      last = said;
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });

const said = async (page: Page) =>
  (await page.locator("html").getAttribute("data-said"))?.trim().split("\n") ?? [];

/** Waits until the region was given a text that holds `words`. */
const hears = (page: Page, words: string) =>
  shownWhen(
    page,
    ({ text }) =>
      document.documentElement.getAttribute("data-said")?.includes(String(text)) === true,
    { text: words },
    { timeout: STEP_MS },
  );

async function pickAnnouncements(page: Page, say: Say, language: string) {
  await openSettings(page, "general");
  const group = page.getByRole("radiogroup", { name: say("settings.announcements.label") });
  const least = group.getByRole("radio", { name: say("settings.announcements.status") });
  assert.equal(await least.getAttribute("aria-checked"), "true");
  await group.getByRole("radio", { name: say("settings.announcements.messages") }).click();
  await group.scrollIntoViewIfNeeded();
  await shown(
    group.locator("[aria-checked=true]").getByText(say("settings.announcements.messages")),
  );
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await shown(group);
    await attachmentShot(page, join(shots, `${language}-${colorScheme}.png`));
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("applycalm://app/index.html#workspace/new");
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a screen reader hears each thing an application needs, and the keyboard stays near`,
    LIMIT,
    async () => {
      const form = forms.pageUrl("greenhouse");
      const say = messagesOf(language);
      const turns = turnsIn(language, form, [ASK_TURN, ANSWERED_TURN]);
      const app = await appWith(`announce-${language}`, language, turns);
      try {
        const { page } = app;
        await setPageSize(page, { width: 1280, height: 900 });
        await pickAnnouncements(page, say, language);
        await listen(page);
        await toFill(page, say, form);
        const asked = say("announce.question", { question: WHY });
        await hears(page, asked);
        const card = page.locator("article").filter({ hasText: WHY });
        await card.getByRole("textbox", { name: say("question.answer") }).fill(ANSWER);
        await card.getByRole("button", { name: say("question.send") }).press("Enter");
        // The answered card has no button any more, so the keyboard goes on in the message box.
        await shown(card.getByText(ANSWER), { timeout: STEP_MS });
        await shown(
          page.getByRole("textbox", { name: say("composer.label") }).and(page.locator(":focus")),
          { timeout: STEP_MS },
        );
        await untilEnded(page, "ended");
        await hears(page, say("status.ready"));
        const heard = await said(page);
        const all = heard.join("\n");
        for (const words of ["waiting.site", "waiting.fit", "waiting.cvChanges"] as const)
          assert.equal(all.split(say(words)).length, 2, `${say(words)} once in:\n${all}`);
        assert.ok(all.includes(say("announce.working")), all);
        // A run that ends on something the person does next says that, and not that it is done.
        assert.ok(!all.includes(say("announce.done")), all);
        // Coming back to the application replays nothing.
        await page.goto("applycalm://app/index.html#applications");
        await page.goBack();
        await shown(page.locator("[data-part=feed]"));
        assert.deepEqual(await said(page), heard);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a run the person stopped says so, and leaves its reason to the activity",
  LIMIT,
  async () => {
    const userData = freshFolder("announce-stop");
    const turns = [{ calls: firstTurnCalls(forms.pageUrl("greenhouse")).slice(0, 1), waits: true }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await listen(page);
      await send(page, say, forms.pageUrl("employer"));
      const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
      await stop.click({ timeout: STEP_MS });
      await hears(page, say("announce.stopped"));
      const all = (await said(page)).join("\n");
      assert.ok(
        !all.includes(say("announce.done")) && !all.includes(say("run.ended.byPerson")),
        all,
      );
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
