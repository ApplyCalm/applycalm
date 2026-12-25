// The side chat of an application (docs/T3_FEATURES.md, row 48), through the real app in English and
// Arabic, light and dark: "/side", "/btw" and the button, answers while the application's agent
// works, what is told before the site is confirmed, the quote, Stop, a restart and the delete. The
// agents are scripted. It keeps pictures in apps/desktop/dist/e2e/side-chat.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts side-chat
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { boxReads } from "./draft-steps.ts";
import { attachmentShot, fitCard, importCvs } from "./fit-steps.ts";
import { connected, toFitTurn } from "./helper-steps.ts";
import { JOB, send, shownId, siteCard, toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import {
  asked,
  box,
  gone,
  hasKeys,
  openAt,
  side,
  sideButton,
  sideField,
  sideNamed,
  sideSaid,
  standing,
  turnsBeside,
  works,
} from "./side-chat-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/side-chat");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const CLAUDE = { name: "Claude Code", vendor: "Anthropic" };

// Made-up data only (AGENTS.md, rule 8).
const WORDS = {
  en: {
    first: "Which of my jobs is closest to this one?",
    answer: "Your support work at Lumen Maps is closest. The posting asks for the same tools.",
    second: "Does the posting name a salary?",
    another: "The posting names no salary.",
    third: "How long is my CV?",
  },
  ar: {
    first: "أي وظائفي أقرب إلى هذه الوظيفة؟",
    answer: "عملك في الدعم لدى لومن مابس هو الأقرب. يطلب الإعلان الأدوات نفسها.",
    second: "هل يذكر الإعلان راتبًا؟",
    another: "لا يذكر الإعلان أي راتب.",
    third: "كم طول سيرتي الذاتية؟",
  },
} as const;

const command = (page: Page, say: Say, name: string) =>
  page
    .getByRole("listbox", { name: say("composer.commands") })
    .getByRole("option")
    .filter({ hasText: name });
const picture = (page: Page, file: string) => attachmentShot(page, join(shots, `${file}.png`));

/** Before the site is confirmed: the menu opens the side chat, which says what waits under it. */
async function beforeSite(page: Page, say: Say, at: string): Promise<void> {
  await send(page, say, LINK);
  const card = await siteCard(page, say, FORM);
  await box(page).press("/");
  await shown(command(page, say, "/clear"));
  await shown(command(page, say, "/side"));
  await picture(page, `${at}-menu`);
  await box(page).press("ArrowDown");
  await box(page).press("Enter");
  await shown(side(page).getByText(say("side.about")));
  await shown(side(page).getByText(say("side.apart"), { exact: true }));
  await shown(side(page).getByText(say("side.beforeSite")));
  await shown(side(page).getByText(say("side.waits")));
  assert.equal(await sideField(page).evaluate((field) => field === document.activeElement), true);
  await picture(page, `${at}-empty`);
  await sideNamed(page, say, "side.show").click();
  await shown(side(page), gone);
  assert.equal(await box(page).inputValue(), "");
  await card.getByRole("button", { name: say("site.confirm") }).click();
}

/** Another provider answers one question, after the notice of who receives it. */
async function asksClaude(page: Page, say: Say, language: "en" | "ar", at: string): Promise<void> {
  const words = WORDS[language];
  await sideField(page).pressSequentially("@haiku");
  const models = page.getByRole("listbox", { name: say("composer.askModels") });
  await shown(models.getByRole("option").filter({ hasText: "Haiku" }), {
    timeout: STEP_MS,
  });
  await sideField(page).press("Enter");
  const notice = side(page).locator("[data-part=model-notice]");
  await shown(notice.getByText(say("settings.providers.cli.sharing", CLAUDE)));
  // One notice says who receives the question, and describes the field.
  assert.equal(await side(page).getByText(say("side.toProvider")).count(), 0);
  const described = await sideField(page).getAttribute("aria-describedby");
  assert.equal(await notice.getAttribute("id"), described);
  await sideField(page).pressSequentially(words.second);
  await picture(page, `${at}-notice`);
  await sideField(page).press("Enter");
  const second = asked(page, words.second);
  await shown(second.getByText(words.another, { exact: true }), { timeout: STEP_MS });
  await shown(second.getByText(CLAUDE.name));
  await shown(side(page).locator("[data-part=asked-model]"), gone);
  await picture(page, `${at}-answers`);
}

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const) {
    const at = `${language}-${appearance}`;
    const words = WORDS[language];
    const say = messagesOf(language);

    void test(
      `in ${at}, a question beside the agent's work gets its answer, and the work goes on as it was`,
      LIMIT,
      async () => {
        const cues = freshFolder(`side-chat-cue-${at}`);
        const [ends, proposes] = [join(cues, "ends"), join(cues, "proposes")];
        const app = await connected(`side-chat-${at}`, { language, appearance }, [
          ...turnsBeside(FORM, proposes),
          { calls: [], says: words.answer, endsWhen: ends },
          { calls: [], says: words.another },
        ]);
        try {
          const { page, userData } = app;
          await importCvs(page);
          await beforeSite(page, say, at);
          await works(page, say);
          const before = await standing(page);
          assert.equal(before.working, true);
          await box(page).fill(`/side ${words.first}`);
          await box(page).press("Enter");
          const first = asked(page, words.first);
          await shown(first.getByText(say("side.working"), { exact: true }), { timeout: STEP_MS });
          assert.equal(await box(page).inputValue(), "");
          await picture(page, `${at}-working`);
          // It goes on while the side chat is closed, and the button says so.
          await sideButton(page).click();
          await shown(side(page), gone);
          await shown(page.getByRole("button", { name: say("side.openWorking"), exact: true }));
          await works(page, say);
          writeFileSync(ends, "");
          await sideSaid(page, say("side.saidAnswer"));
          const news = page.getByRole("button", { name: say("side.openNew"), exact: true });
          await shown(news, { timeout: STEP_MS });
          await picture(page, `${at}-new`);
          await news.click();
          await shown(first.getByText(words.answer, { exact: true }));

          await asksClaude(page, say, language, at);
          assert.deepEqual(await standing(page), before);

          // The two were told the job once the site was confirmed, and the second the first.
          const told = toldTasks(userData).slice(3);
          assert.equal(told.length, 2);
          assert.ok(told.every((task) => task.includes(JOB.description)));
          assert.ok(told[0]?.endsWith(`QUESTION:\n${words.first}`));
          assert.ok(told[1]?.includes(JSON.stringify(words.answer)));

          // The quote goes to the message box, and nothing is sent by itself.
          await first.getByRole("button", { name: say("side.quote"), exact: true }).click();
          await shown(side(page), gone);
          await boxReads(page, `> ${words.answer}\n\n`);
          // The empty line after the quote starts on the side the quote reads from.
          const reads = await box(page).evaluate((field) => {
            const { direction, unicodeBidi } = getComputedStyle(field);
            return `${direction} ${unicodeBidi}`;
          });
          assert.equal(reads, language === "ar" ? "rtl isolate" : "ltr isolate");
          assert.deepEqual(await standing(page), before);
          await picture(page, `${at}-quote`);
          writeFileSync(proposes, "");
          await fitCard(page, say);
        } finally {
          await app.close();
        }
      },
    );
  }

/** The side chat as the last start left it, and its delete, which the person can take back once. */
async function afterRestart(userData: string, language: "en" | "ar", id: string): Promise<void> {
  const [say, words] = [messagesOf(language), WORDS[language]];
  const again = await startApp(userData, { language, appearance: "light" });
  try {
    const { page } = again;
    await openAt(page, id);
    await sideButton(page).click({ timeout: STEP_MS });
    const [first, second] = [asked(page, words.first), asked(page, words.second)];
    await shown(first.getByText(say("side.stopped"), { exact: true }));
    await shown(second.getByText(say("side.appClosed"), { exact: true }));
    await picture(page, `${language}-restarted`);
    await sideNamed(page, say, "side.deleteChat").click();
    const question = page.getByRole("alertdialog");
    await shown(question.getByText(say("side.deleteHelp"), { exact: true }));
    await picture(page, `${language}-delete`);
    await question.getByRole("button", { name: say("side.keep"), exact: true }).click();
    await shown(question, gone);
    await shown(first.getByText(say("side.stopped"), { exact: true }));
    await sideField(page).fill(words.third);
    await sideNamed(page, say, "side.deleteChat").click();
    await question.getByRole("button", { name: say("side.delete"), exact: true }).click();
    await shown(side(page), gone);
    await hasKeys(page, "composer");
    assert.deepEqual(await page.evaluate((key) => window.applycalm.sideChat(key), id), []);
    // Its draft went too, and the feed keeps what the application holds.
    await sideButton(page).click();
    await shown(side(page).getByText(say("side.about")));
    assert.equal(await sideField(page).inputValue(), "");
    assert.equal((await standing(page)).runs, 2);
  } finally {
    await again.close();
  }
}

/**
 * The end of a double press on `at`. The page counts its presses, so the time between the two plays
 * no part.
 */
async function secondPress(page: Page, at: Locator): Promise<void> {
  // The button first ignores the pointer, as it stands where Stop was. The press comes after that.
  await until("button that takes the pointer", async () => {
    const takes = await at.evaluate((button) => getComputedStyle(button).pointerEvents);
    return takes === "none" ? undefined : takes;
  });
  const spot = await at.boundingBox();
  assert.ok(spot);
  await page.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
}

/** Words written while a question is at work wait, and a double press on Stop never sends them. */
async function stopsFirst(page: Page, say: Say, language: "en" | "ar", id: string): Promise<void> {
  const words = WORDS[language];
  const [first, field] = [asked(page, words.first), sideField(page)];
  const [stops, sends] = [sideNamed(page, say, "side.stop"), sideNamed(page, say, "side.send")];
  await shown(first.getByText(say("side.working"), { exact: true }), { timeout: STEP_MS });
  assert.equal(await sends.count(), 0);
  await field.fill(words.second);
  await field.press("Enter");
  await shown(side(page).getByRole("alert").getByText(say("side.busy"), { exact: true }));
  assert.equal(await field.inputValue(), words.second);
  assert.equal(await stops.count(), 0);
  assert.ok(await sends.isDisabled());
  assert.equal(await sends.getAttribute("title"), say("side.busy"));
  await picture(page, `${language}-small`);
  await field.fill("");
  await stops.click();
  await shown(first.getByText(say("side.stopped"), { exact: true }), { timeout: STEP_MS });
  await field.fill(words.second);
  await secondPress(page, sends);
  assert.equal(await field.inputValue(), words.second);
  assert.equal(await field.evaluate((on: HTMLTextAreaElement) => on.readOnly), false);
  const kept = await page.evaluate((key) => window.applycalm.sideChat(key), id);
  assert.equal(kept.length, 1);
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, each Stop ends its own agent, and the side chat stands after a restart until it is deleted`,
    LIMIT,
    async () => {
      const [say, words] = [messagesOf(language), WORDS[language]];
      const settings = { language, appearance: "light" } as const;
      const never = join(freshFolder(`side-chat-never-${language}`), "never");
      const waits = { calls: [], waits: true };
      const app = await connected(`side-chat-stops-${language}`, settings, [
        ...turnsBeside(FORM, never),
        waits,
        waits,
        { calls: [], says: words.another },
      ]);
      let id = "";
      try {
        const { page } = app;
        await toFitTurn(page, say, LINK, FORM);
        await works(page, say);
        id = shownId(page);
        // "/btw" is the same command, and the small window holds the side chat too.
        await setPageSize(page, { width: 960, height: 640 });
        await box(page).fill(`/btw ${words.first}`);
        await box(page).press("Enter");
        const second = asked(page, words.second);
        await stopsFirst(page, say, language, id);
        assert.equal((await standing(page)).working, true);
        await sideNamed(page, say, "side.send").click();
        await shown(second.getByText(say("side.working"), { exact: true }), { timeout: STEP_MS });
        await sideNamed(page, say, "side.close").click();
        await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
        await shown(page.getByRole("button", { name: say("composer.stop"), exact: true }), gone);
        await shown(page.getByRole("button", { name: say("side.openWorking"), exact: true }));
        assert.equal((await standing(page)).working, false);
      } finally {
        await app.close();
      }
      await afterRestart(app.userData, language, id);
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
