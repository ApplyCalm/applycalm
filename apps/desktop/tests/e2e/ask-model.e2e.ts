// "@" in the message box, which asks a helper on a model the person names, and the notice a helper
// on a new provider waits on (ARCHITECTURE §3.7), through the real app in English and Arabic, light
// and dark. The agents are scripted, and the providers' tools are stand-ins that call no AI.
// It keeps pictures in apps/desktop/dist/e2e/ask-model.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts ask-model
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { attachmentShot, FIT_TURN, IMPORT_TURN } from "./fit-steps.ts";
import {
  connected,
  hears,
  listen,
  picture,
  rowOf,
  skipToRecord,
  stands,
  toFitTurn,
} from "./helper-steps.ts";
import { firstTurnCalls, heard, send, shownId, siteCard, toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/ask-model");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");

// Made-up data only (AGENTS.md, rule 8).
const WORDS = {
  en: {
    address: "Write to nour@example.com",
    before: "Which skills ",
    after: "does the posting ask for that my profile does not show?",
    answer: "The posting asks for garden planning software. Your profile does not show it.",
    first: "Compare the profile with the posting, line by line",
    second: "List what the posting asks for",
    third: "Check the dates of each role",
  },
  ar: {
    address: "اكتب إلى nour@example.com",
    before: "ما المهارات ",
    after: "التي يطلبها الإعلان ولا تظهر في ملفي؟",
    answer: "يطلب الإعلان برنامجًا لتخطيط الحدائق، ولا يظهر ذلك في ملفك.",
    first: "قارن الملف بالإعلان سطرًا بعد سطر",
    second: "اذكر ما يطلبه الإعلان",
    third: "راجع تواريخ كل وظيفة",
  },
} as const;
type Language = keyof typeof WORDS;

const CLAUDE = { name: "Claude Code", vendor: "Anthropic" };
const GROK = { name: "Grok Build", vendor: "xAI" };

const box = (page: Page) => page.locator("#composer");
const menu = (page: Page, say: Say) =>
  page.getByRole("listbox", { name: say("composer.askModels") });
const model = (page: Page, say: Say, label: string) =>
  menu(page, say).getByRole("option").filter({ hasText: label });
const chip = (page: Page) => page.locator("[data-part=asked-model]");
const notice = (page: Page) => page.locator("[data-part=model-notice]");
const gone = { state: "detached", timeout: STEP_MS } as const;

const delegate = (task: string, harness: string, name: string) => ({
  name: "ac_delegate",
  arguments: { task, harness, model: name },
});

const viewOf = (page: Page) =>
  page.evaluate(async (id) => {
    const { runs, messages, helpers, working } = await window.applycalm.getJob(id);
    return { runs: runs.length, messages: messages.length, helpers: helpers.length, working };
  }, shownId(page));

/** Puts `text` in the field as a paste does, whose last sign is an "@". */
const pasted = (field: Locator, text: string) =>
  field.evaluate((element, value) => {
    if (!(element instanceof HTMLTextAreaElement)) throw new Error("No field");
    element.setRangeText(value, 0, element.value.length, "end");
    element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
  }, text);

/** What names no model leaves the box as it is. */
async function namesNone(page: Page, say: Say, address: string) {
  await box(page).pressSequentially(address);
  assert.equal(await menu(page, say).count(), 0);
  assert.equal(await box(page).inputValue(), address);
  await pasted(box(page), "Ask @");
  // The page drew what the paste left before it says that no menu came with it.
  await box(page).press("End");
  assert.equal(await page.locator("[data-part=models]").count(), 0);
  await pasted(box(page), "@opus");
  await box(page).press("End");
  assert.equal(await page.locator("[data-part=models]").count(), 0);
  assert.equal(await box(page).inputValue(), "@opus");
  assert.equal(await chip(page).count(), 0);
  await box(page).fill("");
}

/** Keeps a star on grok-two, as the agent menu does, while the message box is already drawn. */
const star = (page: Page) =>
  page.evaluate(() => {
    const starred = [{ source: "grok", model: "grok/grok-two" }];
    localStorage.setItem("applycalm.model.favorites", JSON.stringify(starred));
  });

/** Presses Enter in each way that sends a message, while the open list has found no model. */
async function sendsNothing(page: Page) {
  const [written, before] = [await box(page).inputValue(), await viewOf(page)];
  for (const key of ["Enter", "Meta+Enter", "Control+Enter"]) await box(page).press(key);
  assert.equal(await box(page).inputValue(), written);
  assert.deepEqual(await viewOf(page), before);
}

/** Notes what the box holds as its words go: they and their model stay, and take no change. */
const watchHeld = (page: Page) =>
  box(page).evaluate((field) => {
    if (!(field instanceof HTMLTextAreaElement)) throw new Error("No field");
    new MutationObserver(() => {
      if (!field.readOnly) return;
      const remove = document.querySelector<HTMLButtonElement>("[data-part=asked-model] button");
      const off = remove?.disabled === true || remove?.ariaDisabled === "true";
      document.documentElement.setAttribute("data-held", JSON.stringify([field.value, off]));
    }).observe(field, { attributeFilter: ["readonly"] });
  });
const heldThen = async (page: Page) => Held(await page.locator("html").getAttribute("data-held"));
const Held = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Tuple([Schema.String, Schema.Boolean])),
);

/** Ends once the clock of the helper at work moved. */
async function clockMoves(page: Page, row: Locator) {
  const text = (await row.textContent()) ?? "";
  await shownWhen(
    page,
    ({ was }) => document.querySelector("[data-part=helper]")?.textContent !== was,
    { was: text },
    { timeout: STEP_MS },
  );
}

/** Finds a model by keys alone, with what a screen reader hears of the list. */
async function worksByKeys(page: Page, say: Say, at: string) {
  await star(page);
  await box(page).press("@");
  await shown(model(page, say, "Opus"), { timeout: STEP_MS });
  await shown(model(page, say, "grok-two"), { timeout: STEP_MS });
  const title = page.locator("[data-part=models] [data-part=menu-title]");
  await shown(title.getByText(say("composer.askModels"), { exact: true }));
  // The starred model leads the list.
  await shown(menu(page, say).getByRole("option").first().getByText("grok-two"));
  await attachmentShot(page, join(shots, `${at}-list.png`));
  const active = () => box(page).getAttribute("aria-activedescendant");
  assert.equal(await box(page).getAttribute("aria-controls"), "composer-models");
  const first = await active();
  await box(page).press("ArrowDown");
  assert.notEqual(await active(), first);
  await box(page).press("ArrowUp");
  assert.equal(await active(), first);
  assert.equal(await box(page).evaluate((field) => field === document.activeElement), true);
  await box(page).press("Escape");
  await shown(menu(page, say), gone);
  await box(page).press("Backspace");
  await box(page).pressSequentially("@zzz");
  await shown(page.locator("[data-part=models]").getByText(say("composer.noModel")));
  await attachmentShot(page, join(shots, `${at}-no-match.png`));
  await sendsNothing(page);
  for (const _ of "@zzz") await box(page).press("Backspace");
  await box(page).pressSequentially("@OP");
  await shown(model(page, say, "Opus"));
  assert.equal(await menu(page, say).getByRole("option").count(), 1);
  await box(page).press("Enter");
}

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const) {
    const at = `${language}-${appearance}`;
    const words = WORDS[language];
    const say = messagesOf(language);

    void test(
      `in ${at}, "@" picks a model by keys or pointer, and its helper answers in the feed while no agent works`,
      LIMIT,
      async () => {
        const ends = join(freshFolder(`ask-model-cue-${at}`), "ends");
        const app = await connected(`ask-model-${at}`, { language, appearance }, [
          { calls: firstTurnCalls(FORM) },
          { calls: [], says: words.answer, endsWhen: ends },
        ]);
        try {
          const { page } = app;
          await listen(page);
          await send(page, say, LINK);
          await siteCard(page, say, FORM);
          await namesNone(page, say, words.address);
          await box(page).pressSequentially(words.before);
          await worksByKeys(page, say, at);
          await shown(chip(page).getByText("Opus"));
          assert.equal(await box(page).inputValue(), words.before);
          await shown(notice(page).getByText(say("settings.providers.cli.sharing", CLAUDE)));

          // Backspace before the words takes the model away, and the pointer picks another.
          await box(page).press("Home");
          await box(page).press("Backspace");
          await shown(chip(page), gone);
          assert.equal(await box(page).inputValue(), words.before);
          await box(page).press("End");
          await box(page).press("@");
          await model(page, say, "grok-two").click();
          await shown(chip(page).getByText("grok-two"));
          await shown(notice(page).getByText(say("settings.providers.cli.sharing", GROK)));
          await box(page).pressSequentially(words.after);
          await attachmentShot(page, join(shots, `${at}-chip.png`));

          const before = await viewOf(page);
          await watchHeld(page);
          await page.getByRole("button", { name: say("composer.ask"), exact: true }).click();
          const row = rowOf(page, words.before.trim());
          await stands(row, say, "feed.helper.working");
          await shown(chip(page), gone);
          assert.equal(await box(page).inputValue(), "");
          assert.deepEqual(await heldThen(page), [words.before + words.after, true]);
          await shown(row.getByText(say("feed.helper.yours"), { exact: true }));
          await shown(row.getByText(GROK.name));
          await attachmentShot(page, join(shots, `${at}-working.png`));
          await clockMoves(page, row);
          writeFileSync(ends, "");
          await stands(row, say, "feed.helper.finished");
          await shown(row.getByText(words.answer));
          const asked = words.before + words.after;
          await hears(page, say("announce.helperFinished", { task: asked }));
          await attachmentShot(page, join(shots, `${at}-answer.png`));

          // The helper was told the words, and no turn of the application's own agent began.
          assert.match(
            toldTasks(app.userData).at(-1) ?? "",
            new RegExp(`TASK:\n.*${words.after.slice(0, 8)}`, "u"),
          );
          assert.deepEqual(await viewOf(page), { ...before, helpers: 1 });
        } finally {
          await app.close();
        }
      },
    );

    void test(
      `in ${at}, the agent's helper on a new provider waits for the person's yes, and a no starts none`,
      LIMIT,
      async () => {
        const cues = freshFolder(`ask-notice-cue-${at}`);
        const [asksThird, proposes] = [join(cues, "asks-third"), join(cues, "proposes")];
        const app = await connected(`ask-notice-${at}`, { language, appearance }, [
          IMPORT_TURN,
          { calls: firstTurnCalls(FORM) },
          {
            calls: [
              delegate(words.first, "claude", "opus"),
              delegate(words.second, "grok", "grok-two"),
              { ...delegate(words.third, "claude", "haiku"), when: asksThird },
              ...FIT_TURN.calls.map((call) => ({ ...call, when: proposes })),
            ],
          },
          { calls: [], says: words.answer },
        ]);
        try {
          const { page, userData } = app;
          await listen(page);
          await toFitTurn(page, say, LINK, FORM);
          const [first, second] = [rowOf(page, words.first), rowOf(page, words.second)];
          await shown(first.getByText(say("settings.providers.cli.sharing", CLAUDE)), {
            timeout: STEP_MS,
          });
          await shown(second.getByText(say("settings.providers.cli.sharing", GROK)), {
            timeout: STEP_MS,
          });
          await hears(page, say("announce.helperAsking", { task: words.first }));
          await attachmentShot(page, join(shots, `${at}-notice.png`));
          // No helper got a word yet: the import and two turns are all the harness was told.
          assert.equal(toldTasks(userData).length, 3);

          await second
            .getByRole("button", { name: say("feed.helper.refuse"), exact: true })
            .click();
          await shown(second.getByText(say("feed.helper.declined"), { exact: true }), {
            timeout: STEP_MS,
          });
          await first.getByRole("button", { name: say("feed.helper.allow"), exact: true }).click();
          await stands(first, say, "feed.helper.finished");
          await shown(first.getByText(words.answer));
          // The yes holds for this provider, so its next helper starts at once.
          writeFileSync(asksThird, "");
          await stands(rowOf(page, words.third), say, "feed.helper.finished");
          await attachmentShot(page, join(shots, `${at}-answered.png`));
          const told = heard(userData, "ac_delegate").map(
            (reply) => Schema.decodeUnknownSync(Delegated)(reply).structuredContent.status,
          );
          assert.deepEqual(told, ["waitingForPerson", "waitingForPerson", "working"]);
          assert.equal(toldTasks(userData).length, 5);
          writeFileSync(proposes, "");
          if (appearance === "light") await readRecord(page, say, language);
        } finally {
          await app.close();
        }
      },
    );
  }

const Delegated = Schema.Struct({ structuredContent: Schema.Struct({ status: Schema.String }) });

/** The record names the provider and model of each helper under the agent that asked it. */
async function readRecord(page: Page, say: Say, language: Language) {
  const workers = await skipToRecord(page, say);
  const helpers = workers.locator("li li");
  await shown(helpers.filter({ hasText: WORDS[language].first }).getByText(CLAUDE.name));
  await shown(helpers.filter({ hasText: WORDS[language].second }).getByText(GROK.name));
  await picture(page, workers, join(shots, `${language}-record`));
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a helper asked while the agent works answers, and Stop in the box ends the agent and its helpers`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const words = WORDS[language];
      const app = await connected(
        `ask-model-working-${language}`,
        { language, appearance: "light" },
        [
          IMPORT_TURN,
          { calls: firstTurnCalls(FORM) },
          { calls: [], waits: true },
          { calls: [], says: words.answer },
          { calls: [], waits: true },
        ],
      );
      try {
        const { page } = app;
        await toFitTurn(page, say, LINK, FORM);
        const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
        await shown(stop, { timeout: STEP_MS });
        const before = await viewOf(page);
        const writes = async (text: string) => {
          await box(page).pressSequentially("@haiku");
          await shown(model(page, say, "Haiku"), { timeout: STEP_MS });
          await box(page).press("Tab");
          await box(page).pressSequentially(text);
          await shown(page.getByRole("button", { name: say("composer.ask"), exact: true }));
          await shown(stop);
        };
        await writes(words.first);
        await picture(page, page.locator("form[data-draft]"), join(shots, `${language}-stop`));
        await box(page).press("Enter");
        const row = rowOf(page, words.first);
        await stands(row, say, "feed.helper.finished");
        await shown(row.getByText(words.answer));
        await shown(stop);
        assert.deepEqual(await viewOf(page), { ...before, helpers: 1 });
        assert.equal(before.working, true);

        await writes(words.second);
        await box(page).press("Enter");
        await stands(rowOf(page, words.second), say, "feed.helper.working");
        await shown(chip(page), gone);
        // Stop is in reach while the person writes to another helper, and their words stay.
        await writes(words.third);
        await stop.click();
        await stands(rowOf(page, words.second), say, "feed.helper.stoppedWithRun");
        await shown(stop, gone);
        assert.equal(await box(page).inputValue(), words.third);
        assert.equal((await viewOf(page)).working, false);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
