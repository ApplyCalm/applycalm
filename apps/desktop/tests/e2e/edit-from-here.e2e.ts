// "Edit from here" on a message of the person's (docs/T3_FEATURES.md §3), through the real app with
// the scripted stand-in for the agent, in English and in Arabic: what the dialog says, the message
// back in the box, what a later turn is told, the feed after a restart, when the button is off, and
// a message with a picture. It keeps pictures in apps/desktop/dist/e2e/edit-from-here.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts edit-from-here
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
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { approveCv, handoff, read, TAILOR_TURN, untilEnded } from "./fill-steps.ts";
import {
  appWith,
  attachmentShot,
  FIT_TURN,
  IMPORT_TURN,
  importCvs,
  toFitCard,
} from "./fit-steps.ts";
import { firstTurnCalls, follows, send, siteCard, toldData, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { drawnPng, holds, pick, png } from "./picture-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, "..", "..", "dist", "e2e", "edit-from-here");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const CALLS = firstTurnCalls(FORM);
const WORDS = {
  en: {
    first: "Lead with the map work, then the garden planner I built last year.",
    heardFirst: "I will put the map work first in your CV and in the cover note.",
    old: "I can start in May.",
    heardOld: "I will write May wherever the form asks for a start date.",
    also: "And keep the cover note short.",
    heardAlso: "I will keep it to one paragraph.",
    changed: "I can start in June.",
    heardChanged: "I will write June.",
    later: "Which form is it?",
  },
  ar: {
    first: "ابدأ بعمل الخرائط، ثم مخطط الحديقة الذي أنجزته في العام الماضي.",
    heardFirst: "سأضع عمل الخرائط أولاً في سيرتك الذاتية وفي رسالة التقديم.",
    old: "أستطيع البدء في مايو.",
    heardOld: "سأكتب مايو أينما سأل النموذج عن تاريخ البدء.",
    also: "واجعل رسالة التقديم قصيرة.",
    heardAlso: "سأكتفي بفقرة واحدة.",
    changed: "أستطيع البدء في يونيو.",
    heardChanged: "سأكتب يونيو.",
    later: "أي نموذج هو؟",
  },
} as const;

const Told = Schema.Struct({
  messages: Schema.Array(Schema.String),
  pictures: Schema.optionalKey(Schema.Array(Schema.String)),
});
const readData = Schema.decodeUnknownSync(Schema.fromJsonString(Told));
/** The person's messages each turn was told, the first turn first. */
const told = (userData: string) => toldData(userData).map((data) => readData(data).messages);

const box = (page: Page) => page.locator("#composer");
const feed = (page: Page) => page.locator("[data-part=feed]");
/** The feed's entry of the message `text`. */
const entry = (page: Page, text: string) =>
  feed(page)
    .locator("li")
    .filter({ has: page.locator('[data-from="person"]').getByText(text, { exact: true }) });
const pencil = (page: Page, say: Say, text: string) =>
  entry(page, text).getByRole("button", { name: say("feed.editFrom") });
const dialog = (page: Page, say: Say) =>
  page.getByRole("alertdialog", { name: say("feed.editFromTitle") });
const line = (page: Page, say: Say) => feed(page).getByText(say("feed.editedFrom"));
const gone = { state: "detached", timeout: STEP_MS } as const;

/** Sends `text`, and waits for the agent's reply and the end of its turn. */
async function reply(page: Page, say: Say, text: string, answer: string): Promise<void> {
  await send(page, say, text);
  await shown(feed(page).getByText(answer, { exact: true }), { timeout: STEP_MS });
  await isOn(page, say, text);
}

/** Waits until the message `text` can be edited from. */
const isOn = (page: Page, say: Say, text: string) =>
  shownWhen(
    page,
    ({ words, name }) =>
      [...document.querySelectorAll("[data-part=feed] li")].some(
        (item) =>
          item.querySelector("[data-from=person]")?.textContent?.includes(String(words)) &&
          item.querySelector(`button[aria-label="${name}"]:enabled`) !== null,
      ),
    { words: text, name: say("feed.editFrom") },
    { timeout: STEP_MS },
  );

/** Opens the question on the message `text`, by the pointer. */
async function ask(page: Page, say: Say, text: string) {
  await entry(page, text).locator('[data-from="person"]').hover();
  await pencil(page, say, text).click();
  await shown(dialog(page, say), { timeout: STEP_MS });
  return dialog(page, say);
}

/** The entries of the feed that are set aside, by their words. */
const asides = (page: Page) =>
  feed(page)
    .locator("li[data-aside]")
    .evaluateAll((items) => items.map((item) => item.textContent));

/** What a step reads: the language's words and messages, and the name of its pictures. */
interface Look {
  readonly at: string;
  readonly say: Say;
  readonly words: (typeof WORDS)["en" | "ar"];
}

/** Cancel changes nothing, and the keys go back to the button. */
async function cancelKeeps(page: Page, { at, say, words }: Look): Promise<void> {
  const question = await ask(page, say, words.old);
  await attachmentShot(page, join(shots, `${at}-dialog.png`));
  await question.getByRole("button", { name: say("feed.cancel") }).click();
  await shown(question, gone);
  assert.deepEqual([await asides(page), await box(page).inputValue()], [[], ""]);
  assert.ok(await pencil(page, say, words.old).evaluate((own) => own === document.activeElement));
}

/** The message comes back after what the box holds, and the feed sets aside all it began. */
async function comesBack(page: Page, { at, say, words }: Look): Promise<void> {
  await box(page).fill("…");
  const again = await ask(page, say, words.old);
  await again.getByRole("button", { name: say("feed.editFrom") }).click();
  await shown(line(page, say), { timeout: STEP_MS });
  await shownWhen(
    page,
    ({ text }) => {
      const field = document.activeElement;
      return (
        field instanceof HTMLTextAreaElement &&
        field.value === text &&
        field.selectionStart === field.value.length
      );
    },
    { text: `…\n\n${words.old}` },
    { timeout: STEP_MS },
  );
  const set = await asides(page);
  for (const text of [words.old, words.heardOld, words.also, words.heardAlso])
    assert.ok(
      set.some((item) => item?.includes(text)),
      `${text} is not set aside`,
    );
  assert.ok(!set.some((item) => item?.includes(words.first)));
  assert.equal(await follows(page, words.heardAlso, say("feed.editedFrom")), true);
  assert.equal(await pencil(page, say, words.old).count(), 0);
  await isOn(page, say, words.first);
  // The picture shows both buttons beside a message as wide as they get.
  await entry(page, words.first).locator('[data-from="person"]').hover();
  await attachmentShot(page, join(shots, `${at}-aside.png`));
}

interface Turning {
  readonly userData: string;
  /** The file whose making ends the turn that reads the changed message. */
  readonly end: string;
}

/** The changed message goes to a turn in the old one's place. */
async function takesItsPlace(
  page: Page,
  { at, say, words }: Look,
  { userData, end }: Turning,
): Promise<void> {
  await box(page).fill("");
  await send(page, say, words.changed);
  await shown(feed(page).getByText(words.heardChanged, { exact: true }), {
    timeout: STEP_MS,
  });
  // The turn still works, so nothing can go back yet.
  assert.equal(
    await pencil(page, say, words.first).getAttribute("title"),
    say("feed.editFromWorking"),
  );
  assert.equal(await pencil(page, say, words.first).isDisabled(), true);
  writeFileSync(end, "");
  await isOn(page, say, words.changed);
  assert.equal(await follows(page, say("feed.editedFrom"), words.changed), true);
  assert.deepEqual(told(userData), [
    [],
    [words.first],
    [words.first, words.old],
    [words.first, words.old, words.also],
    [words.first, words.changed],
  ]);
  await attachmentShot(page, join(shots, `${at}-changed.png`));
}

/** Nothing can go back while the site card waits for an answer. */
async function waitsForSite(page: Page, { say, words }: Look): Promise<void> {
  await send(page, say, words.later);
  await siteCard(page, say, FORM);
  await shownWhen(
    page,
    ({ title }) => document.querySelector(`button[title="${title}"]:disabled`) !== null,
    { title: say("feed.editFromAsked") },
    { timeout: STEP_MS },
  );
}

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const) {
    const at = `${language}-${appearance}`;
    const words = WORDS[language];
    const say = messagesOf(language);
    const look = { at, say, words };

    void test(
      `in ${at}, the message comes back to the box, and later turns are told the changed one in its place`,
      LIMIT,
      async () => {
        const userData = freshFolder(`edit-from-here-${at}`);
        const cues = freshFolder(`edit-from-here-${at}-cues`);
        const end = join(cues, "end");
        const calls = CALLS.slice(0, 1);
        const turns = [
          { calls },
          { calls, says: words.heardFirst },
          { calls, says: words.heardOld },
          { calls, says: words.heardAlso },
          { calls, says: words.heardChanged, endsWhen: end },
          { calls: CALLS },
        ];
        writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
        const first = await startApp(userData, { language, appearance });
        let route = "";
        try {
          const { page } = first;
          await send(page, say, LINK);
          await untilEnded(page, "ended");
          await reply(page, say, words.first, words.heardFirst);
          await reply(page, say, words.old, words.heardOld);
          await reply(page, say, words.also, words.heardAlso);

          await cancelKeeps(page, look);
          await comesBack(page, look);
          await takesItsPlace(page, look, { userData, end });
          await waitsForSite(page, look);
          route = page.url().slice(page.url().indexOf("#"));
        } finally {
          await first.close();
        }
        const second = await startApp(userData, { language, appearance });
        try {
          const { page } = second;
          await page.evaluate((hash) => {
            location.hash = hash;
          }, route);
          await shown(line(page, say), { timeout: STEP_MS });
          assert.equal(await follows(page, words.heardAlso, say("feed.editedFrom")), true);
          assert.equal(await follows(page, say("feed.editedFrom"), words.changed), true);
          assert.equal((await asides(page)).length > 0, true);
        } finally {
          await second.close();
        }
      },
    );
  }

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a message's picture comes back with it, and the CV that waits stays the person's to approve`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const words = WORDS[language];
      const finish = { calls: [read, handoff("button_needs_human", "Check the form.")] };
      const app = await appWith(`edit-from-here-picture-${language}`, language, [
        IMPORT_TURN,
        { calls: CALLS },
        FIT_TURN,
        TAILOR_TURN,
        finish,
      ]);
      try {
        const { page, userData } = app;
        await setPageSize(page, { width: 960, height: 640 });
        await importCvs(page);
        const card = await toFitCard(page, say, { link: LINK, form: FORM });
        await pick(page, [png("question.png", await drawnPng(page, "When can you start?"))]);
        await holds(page, say, 1);
        await send(page, say, words.old);
        await shown(entry(page, words.old).locator("[data-part=pictures] img"), {
          timeout: STEP_MS,
        });
        await card.getByRole("button", { name: say("fit.tailor") }).click();
        await untilKind(page, "tailor");
        await isOn(page, say, words.old);
        const question = await ask(page, say, words.old);
        await attachmentShot(page, join(shots, `${language}-small-dialog.png`));
        await question.getByRole("button", { name: say("feed.editFrom") }).click();
        await shown(line(page, say), { timeout: STEP_MS });
        await holds(page, say, 1);
        assert.equal(await box(page).inputValue(), words.old);
        await attachmentShot(page, join(shots, `${language}-small-back.png`));
        await box(page).fill(words.changed);
        await page.getByRole("button", { name: say("composer.send"), exact: true }).click();
        await shown(entry(page, words.changed).locator("[data-part=pictures] img"), {
          timeout: STEP_MS,
        });
        await approveCv(page, say, "handoff");
        const last = readData(toldData(userData).at(-1) ?? "");
        assert.deepEqual(last, { messages: [words.changed], pictures: ["question.png"] });
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
