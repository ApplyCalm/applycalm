// "@" in the message box, which mentions another application or an entry of the profile
// (docs/T3_FEATURES.md §3), through the real app with the scripted stand-in for the agent, in
// English in light and Arabic in dark. What a chip shows is what the agent is told, and nothing of
// the other application's messages goes. It keeps pictures in apps/desktop/dist/e2e/mentions.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts mentions
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { keepMessage } from "@applycalm/core/messages";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { startRun } from "@applycalm/core/runs";
import { Effect, Schema } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { boxReads } from "./draft-steps.ts";
import { attachmentShot, FIT_TURN, fitCard, importTurn, LUMEN } from "./fit-steps.ts";
import { connected, toFitTurn } from "./helper-steps.ts";
import { firstTurnCalls, shownId, toldData } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/mentions");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const WORDS = {
  en: {
    company: "Tern Labs",
    role: "Mobile Engineer",
    find: "@ter",
    findEntry: "@lum",
    question: "When could you start?",
    answer: "From 1 March, after my notice.",
    private: "I told Tern Labs I am moving in May.",
    before: "Say it as you did there ",
    after: "and lead with the map work.",
  },
  ar: {
    company: "مختبرات خطاف",
    role: "مهندس تطبيقات",
    find: "@خطا",
    findEntry: "@لومن",
    question: "متى يمكنك البدء؟",
    answer: "من 1 مارس، بعد مدة الإشعار.",
    private: "أخبرت الشركة أنني سأنتقل في مايو.",
    before: "قلها كما قلتها هناك ",
    after: "وابدأ بعمل الخرائط.",
  },
} as const;
type Words = (typeof WORDS)[keyof typeof WORDS];

// The smallest window (main.ts), whose agent pane is 360 px wide.
const NARROW = { width: 960, height: 640 } as const;
const gone = { state: "detached", timeout: STEP_MS } as const;
const box = (page: Page) => page.locator("#composer");
const menu = (page: Page) => page.locator("[data-part=models]");
const options = (page: Page) => menu(page).getByRole("option");
const chips = (page: Page) => page.locator("[data-part=draft-mentions] li");
const popover = (page: Page) => page.locator("[data-part=mention-facts]");
const hasKeys = (page: Page, selector: string) =>
  shownWhen(
    page,
    ({ wanted }) => document.activeElement?.matches(String(wanted)),
    { wanted: selector },
    { timeout: STEP_MS },
  );

const TAILOR_TURN = { calls: [{ name: "ac_resume_propose_diff", arguments: { patches: [] } }] };

/** Another application, with an answer saved for any form and a message of the person's. */
const seed = (words: Words) => async (userData: string) => {
  const folder = join(userData, "workspace");
  mkdirSync(folder);
  await Effect.runPromise(
    Effect.provide(
      Effect.gen(function* () {
        const { company, role: roleTitle } = words;
        const sourceUrl = "https://jobs.example.com/tern";
        const id = yield* addApplication({
          company,
          roleTitle,
          location: null,
          sourceUrl,
          status: "applied",
        });
        const run = yield* startRun(id, "codex");
        yield* askQuestion(run, { question: words.question });
        yield* answerQuestion(id, { number: 1, text: words.answer, save: true });
        yield* keepMessage(id, { text: words.private });
      }),
      storageLayer(folder),
    ),
  );
};

const setNarrow = (page: Page) => setPageSize(page, NARROW);
const setWide = (page: Page) => setPageSize(page, { width: 1280, height: 768 });

/** Keeps a picture of the page in the smallest window, and makes it wide again. */
async function narrowShot(page: Page, name: string) {
  await setNarrow(page);
  await shown(box(page));
  await attachmentShot(page, join(shots, `${name}.png`));
  await setWide(page);
}

/** What a screen reader hears as a mention comes or goes. */
const heard = (page: Page, words: string) =>
  shownWhen(
    page,
    ({ wanted }) =>
      [...document.querySelectorAll("[aria-live=polite]")].some((region) =>
        // Each name stands between two marks that isolate its direction.
        region.textContent.replaceAll(/[\u2066-\u2069]/gu, "").includes(String(wanted)),
      ),
    { wanted: words },
    { timeout: STEP_MS },
  );

/** The menu while the message mentions something: no model, and a line that says why. */
async function leavesModelsOut(page: Page, say: Say, words: Words, at: string) {
  await box(page).focus();
  await box(page).pressSequentially("@");
  await shown(menu(page).getByText(say("composer.mention.noModels"), { exact: true }));
  await shown(options(page).first());
  assert.equal(await options(page).getByText("Opus").count(), 0);
  assert.equal(await options(page).getByText(words.company).count(), 0);
  await attachmentShot(page, join(shots, `${at}-no-models.png`));
  await box(page).press("Backspace");
  await shown(menu(page), gone);
}

/** The whole menu: other applications, the profile and the models, each under its title. */
async function readsMenu(page: Page, say: Say, words: Words, at: string) {
  await shown(page.getByPlaceholder(say("composer.placeholderMentions"), { exact: true }));
  await narrowShot(page, `${at}-empty-narrow`);
  await box(page).press("@");
  await shown(options(page).getByText(words.role), { timeout: STEP_MS });
  await shown(options(page).getByText("Opus"), { timeout: STEP_MS });
  const titles = menu(page).locator("[data-part=menu-title]");
  assert.deepEqual(await titles.allTextContents(), [
    say("composer.mention.applications"),
    say("composer.mention.entries"),
    say("composer.askModels"),
  ]);
  // Every name starts on one line, whatever its icon.
  const starts = await options(page).evaluateAll((rows) =>
    rows.map((row) => {
      const [name] = row.getElementsByTagName("bdi");
      const { left = 0, right = 0 } = name?.getBoundingClientRect() ?? {};
      return Math.round(getComputedStyle(row).direction === "rtl" ? right : left);
    }),
  );
  assert.equal(new Set(starts).size, 1, `the names start at ${starts.join(", ")}`);
  // The application on screen is not among the others.
  assert.equal(await menu(page).getByText(words.company).count(), 1);
  await attachmentShot(page, join(shots, `${at}-menu.png`));
  await box(page).press("Backspace");
  await shown(menu(page), gone);
}

/** Picks the application by keys, and reads in its popover what the agent gets. */
async function mentionsOther(page: Page, say: Say, words: Words, at: string) {
  await box(page).pressSequentially(words.find);
  await shown(options(page).getByText(words.role), { timeout: STEP_MS });
  assert.equal(await options(page).count(), 1);
  await box(page).press("Enter");
  await shown(chips(page).getByText(words.company));
  await boxReads(page, words.before);
  await leavesModelsOut(page, say, words, at);
  await chips(page).locator("[data-part=mention]").focus();
  await page.keyboard.press("Enter");
  const facts = popover(page);
  await shown(facts.getByText(words.answer, { exact: true }), { timeout: STEP_MS });
  for (const text of [words.company, words.role, words.question, say("status.applied")])
    await shown(facts.getByText(text, { exact: true }));
  assert.equal(await facts.getByText(words.private).count(), 0);
  await attachmentShot(page, join(shots, `${at}-application.png`));
  await narrowShot(page, `${at}-application-narrow`);
  await page.keyboard.press("Escape");
  await shown(facts, gone);
  await hasKeys(page, "[data-part=mention]");
  await attachmentShot(page, join(shots, `${at}-focus.png`));
}

/** Picks the profile's entry with the pointer, and reads what goes of it. */
async function mentionsEntry(page: Page, { entry, find }: Mentioned, at: string) {
  await box(page).focus();
  await box(page).press("End");
  await box(page).pressSequentially(find);
  await options(page).getByText(entry.title).click();
  await shown(chips(page).getByText(entry.title));
  assert.equal(await chips(page).count(), 2);
  await chips(page).getByText(entry.title).click();
  await shown(popover(page).getByText(entry.line, { exact: true }), { timeout: STEP_MS });
  await attachmentShot(page, join(shots, `${at}-entry.png`));
  await page.keyboard.press("Escape");
  await shown(popover(page), gone);
}

interface Mentioned {
  readonly entry: (typeof LUMEN)["en" | "ar"];
  readonly find: string;
}

/** Takes the entry out by a key, and has a draft keep the application until it comes back. */
async function keepsInDraft(page: Page, say: Say, words: Words, { entry, find }: Mentioned) {
  // Backspace before the words takes out the last one, and a draft keeps the other.
  await box(page).focus();
  await box(page).press("Home");
  await box(page).press("Backspace");
  await shown(chips(page).getByText(entry.title), gone);
  await heard(page, say("composer.mention.removed", { name: entry.title }));
  await box(page).press("ControlOrMeta+s");
  await boxReads(page, "");
  assert.equal(await chips(page).count(), 0);
  await box(page).press("ControlOrMeta+s");
  await boxReads(page, words.before);
  await shown(chips(page).getByText(words.company));
  await box(page).press("End");
  await box(page).pressSequentially(find);
  await options(page).getByText(entry.title).click();
}

const Told = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      messages: Schema.Array(Schema.String),
      mentioned: Schema.Struct({
        messages: Schema.Unknown,
        facts: Schema.Array(Schema.Record(Schema.String, Schema.Unknown)),
      }),
    }),
  ),
);

/** The last turn was told what the chips showed, and none was told the other's message. */
function toldWhatWasShown(all: readonly string[], words: Words, line: string) {
  const { messages, mentioned } = Told(all.at(-1) ?? "");
  const text = words.before + words.after;
  const message = messages.indexOf(text) + 1;
  assert.deepEqual(mentioned.messages, [{ message, words: text, mentions: [1, 2] }]);
  const [other, entry] = mentioned.facts;
  const { company, role, question, answer } = words;
  assert.deepEqual(
    [other?.["company"], other?.["role"], other?.["status"]],
    [company, role, "applied"],
  );
  const saved = JSON.stringify(other?.["savedAnswers"]);
  assert.ok(saved.includes(question) && saved.includes(answer));
  assert.ok(JSON.stringify(entry).includes(line));
  assert.ok(all.every((data) => !data.includes(words.private)));
}

/** Goes on from the fit card, which starts the turn that reads the message, until it is over. */
async function answered(page: Page, say: Say) {
  const id = shownId(page);
  const job = () => page.evaluate((of) => window.applycalm.getJob(of), id);
  const before = (await job()).runs.length;
  const feed = page.locator("[data-part=feed]");
  await feed.getByRole("button", { name: say("fit.tailor") }).click();
  await until("end of the turn", async () => {
    const { runs, working, goingOn } = await job();
    return (runs.length > before && !working && !goingOn) || undefined;
  });
  await shown(page.locator("[data-part=queued]"), { state: "detached" });
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  const at = `${language}-${appearance}`;
  const words = WORDS[language];
  const say = messagesOf(language);

  void test(
    `in ${at}, a message mentions an application and an entry, and the agent is told what the chips show`,
    LIMIT,
    async () => {
      const app = await connected(
        `mentions-${at}`,
        { language, appearance },
        [importTurn(language), { calls: firstTurnCalls(FORM) }, FIT_TURN, TAILOR_TURN],
        { seed: seed(words) },
      );
      try {
        const { page, userData } = app;
        await toFitTurn(page, say, LINK, FORM);
        await fitCard(page, say);
        await readsMenu(page, say, words, at);
        await box(page).pressSequentially(words.before);
        await mentionsOther(page, say, words, at);
        await mentionsEntry(page, { entry: LUMEN[language], find: words.findEntry }, at);

        await keepsInDraft(page, say, words, { entry: LUMEN[language], find: words.findEntry });
        await box(page).pressSequentially(words.after);
        await shown(page.getByText(say("composer.mention.toProvider"), { exact: true }));
        await attachmentShot(page, join(shots, `${at}-chips.png`));
        await setNarrow(page);
        await shown(chips(page).getByText(words.company));
        await attachmentShot(page, join(shots, `${at}-narrow.png`));
        await setWide(page);

        const before = toldData(userData).length;
        await box(page).press("Enter");
        const sent = page.locator("[data-part=mentions]");
        await shown(sent.getByText(words.company), { timeout: STEP_MS });
        assert.equal(await chips(page).count(), 0);
        await attachmentShot(page, join(shots, `${at}-sent.png`));
        await answered(page, say);

        const all = toldData(userData);
        assert.equal(all.length, before + 1);
        toldWhatWasShown(all, words, LUMEN[language].line);
      } finally {
        await app.close();
      }
    },
  );
}

/** The chip of something deleted says why nothing goes, before a press and in its popover. */
async function saysWhy(page: Page, say: Say, why: string) {
  const chip = page.locator("[data-part=mention]");
  await shownWhen(
    page,
    ({ wanted }) =>
      document
        .querySelector("[data-part=mention]")
        ?.getAttribute("aria-label")
        ?.includes(String(wanted)),
    { wanted: why },
    { timeout: STEP_MS },
  );
  // With no words the message cannot go, and the button is off.
  const form = page.locator("form").filter({ has: box(page) });
  const send = form.getByRole("button", { name: say("composer.send"), exact: true });
  assert.equal(await send.isDisabled(), true);
  await attachmentShot(page, join(shots, "send-off.png"));
  await chip.click();
  await shown(popover(page).getByText(why, { exact: true }), { timeout: STEP_MS });
  await attachmentShot(page, join(shots, "gone.png"));
  await page.keyboard.press("Escape");
  await shown(popover(page), gone);
}

void test(
  "a mention of a deleted application says that the agent gets nothing of it",
  LIMIT,
  async () => {
    const words = WORDS.en;
    const say = messagesOf("en");
    const app = await connected(
      "mentions-gone",
      { language: "en", appearance: "light" },
      [importTurn("en"), { calls: firstTurnCalls(FORM) }, FIT_TURN],
      { seed: seed(words) },
    );
    try {
      const { page } = app;
      await toFitTurn(page, say, LINK, FORM);
      await fitCard(page, say);
      const mentionsIt = async () => {
        await box(page).pressSequentially(words.find);
        await options(page).getByText(words.role).click();
        await shown(chips(page).getByText(words.company));
      };
      // One goes in a message, one in a draft, and one stands in the box.
      await mentionsIt();
      await box(page).pressSequentially(words.after);
      await box(page).press("Enter");
      const sent = page.locator("[data-part=mentions]");
      await shown(sent.getByText(words.company), { timeout: STEP_MS });
      await mentionsIt();
      await box(page).press("ControlOrMeta+s");
      await shown(chips(page), gone);
      await mentionsIt();
      await page.evaluate(() => window.applycalm.deleteApplication("1"));
      const deleted = say("composer.mention.deletedApplication");
      await shown(sent.getByText(deleted, { exact: true }), { timeout: STEP_MS });
      assert.equal(await sent.getByText(words.company).count(), 0);
      await page.locator("[data-part=stash]").click();
      const draft = page.locator("[data-part=stash-menu] [data-part=take-back]");
      await shown(draft.getByText(deleted), { timeout: STEP_MS });
      await attachmentShot(page, join(shots, "deleted.png"));
      await page.keyboard.press("Escape");
      await shown(draft, gone);
      await shown(chips(page).getByText(deleted, { exact: true }), { timeout: STEP_MS });
      assert.equal(await chips(page).getByText(words.company).count(), 0);
      await saysWhy(page, say, say("composer.mention.wasDeleted"));
      // The menu offers it no more, and nothing else has its name.
      await box(page).focus();
      await box(page).pressSequentially(words.find);
      await shown(menu(page).getByText(say("composer.mention.none"), { exact: true }), {
        timeout: STEP_MS,
      });
      await attachmentShot(page, join(shots, "no-match.png"));
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
