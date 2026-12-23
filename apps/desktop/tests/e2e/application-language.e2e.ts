// The application's own language in the real app (ARCHITECTURE §12.5): the fit card shows the
// posting's, the person changes it, and each later turn works in it. A saved answer in another
// language than the form's comes back as a translated draft the person checks. The agent is scripted.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { fakeTasksFile, LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { tabPage, TAILOR_TURN, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import {
  appWith,
  attachmentShot,
  FIT_TURN,
  importCvs,
  importTurn,
  toFitCard,
} from "./fit-steps.ts";
import { firstTurnCalls, JOB, shownId, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { ANSWERED_TURN, ASK_TURN, WHY } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("greenhouse");
const shots = join(dirname(fileURLToPath(import.meta.url)), "../../dist/e2e/application-language");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
// The height of the window behind the page, as a taller page is cut off in its picture.
const WIDE = { width: 1280, height: 768 };
const LOOKS = [
  ["en", "light", "German"],
  ["en", "dark", "German"],
  ["ar", "light", "الألمانية"],
  ["ar", "dark", "الألمانية"],
] as const;

/** Every task the fake agent was given, the first first. */
const tasksOf = (userData: string): readonly string[] =>
  readFileSync(fakeTasksFile(userData), "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => Schema.decodeUnknownSync(Schema.fromJsonString(Schema.String))(line));

for (const [language, appearance, german] of LOOKS)
  void test(
    `the person changes the language the application goes out in, and tailoring works in it (${language}, ${appearance})`,
    LIMIT,
    async () => {
      const turns = [importTurn("en"), { calls: firstTurnCalls(FORM) }, FIT_TURN, TAILOR_TURN];
      const app = await appWith(`language-${language}-${appearance}`, language, turns, appearance);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await importCvs(page);
        const card = await toFitCard(page, say, { link: FORM, form: FORM });
        await untilEnded(page, "ended");
        await setPageSize(page, WIDE);
        const picker = card.locator("[data-part=application-language]");
        await picker.scrollIntoViewIfNeeded();
        await shown(picker);
        await attachmentShot(page, join(shots, `${language}-${appearance}-card.png`));
        await picker.click();
        const box = page.locator("input[role=combobox]");
        await shown(box);
        await box.fill(german);
        await attachmentShot(page, join(shots, `${language}-${appearance}-picker.png`));
        await page.getByRole("option", { name: german }).first().click();
        await card.getByRole("button", { name: say("fit.tailor") }).click();
        const chosen = card.locator("[data-language=de]");
        await shown(chosen, { timeout: STEP_MS });
        assert.equal(await chosen.textContent(), german);
        await untilKind(page, "tailor");
        await untilEnded(page, "ended");
        await chosen.scrollIntoViewIfNeeded();
        await attachmentShot(page, join(shots, `${language}-${appearance}-chosen.png`));
        const [fit = "", tailor = ""] = tasksOf(app.userData).slice(-2);
        assert.match(fit, /"language":\s*"en"/);
        assert.match(tailor, /"language":\s*"de"/);
      } finally {
        await app.close();
      }
    },
  );

/** Makes the recorded job of `userData` one an earlier build kept: an Arabic posting, no language. */
function fromEarlierBuild(userData: string): void {
  const workspace = join(userData, "workspace");
  const db = new DatabaseSync(join(workspace, DATABASE_FILE));
  try {
    const row = db.prepare("UPDATE applications SET language = NULL RETURNING workspace_dir").get();
    const file = join(workspace, String(row?.["workspace_dir"]), "job.md");
    const posting = readFileSync(file, "utf8");
    assert.ok(posting.includes(JOB.description));
    writeFileSync(file, posting.replace(JOB.description, "نبني برامج لتخطيط الحدائق."));
  } finally {
    db.close();
  }
}

void test(
  "the fit card of a job an earlier build recorded opens with its posting's language, whatever its CV's",
  LIMIT,
  async () => {
    const turns = [importTurn("en"), { calls: firstTurnCalls(FORM) }, FIT_TURN];
    const app = await appWith("language-earlier", "en", turns);
    try {
      const { page } = app;
      await importCvs(page);
      await toFitCard(page, messagesOf("en"), { link: FORM, form: FORM });
      await untilEnded(page, "ended");
      fromEarlierBuild(app.userData);
      await page.goto(`applycalm://app/index.html?reload=1#workspace/${shownId(page)}`);
      const picker = page.locator("[data-part=application-language]");
      await shown(picker, { timeout: STEP_MS });
      assert.equal(await picker.textContent(), "Arabic");
    } finally {
      await app.close();
    }
  },
);

const ARABIC_QUESTION = "لماذا تريد العمل معنا؟";
const ARABIC_ANSWER = "أحب مساعدة المتطوعين في الحدائق المجتمعية على استخدام أدواتهم.";
// Persian has letters Arabic's alphabet lacks, so ApplyCalm knows no language for it.
const PERSIAN_ANSWER = "دوست دارم به داوطلبان باغ های محلی کمک کنم.";
const TRANSLATED = "I like helping community garden volunteers use their tools.";
const FIRST_ASK = {
  calls: [
    ...ASK_TURN.calls.slice(0, -2),
    { name: "ac_ask_user", arguments: { question: ARABIC_QUESTION } },
  ],
};
const TRANSLATED_ASK = {
  calls: [
    { name: "ac_qa_lookup", arguments: { question: "" } },
    {
      name: "ac_ask_user",
      arguments: { question: WHY, draft: TRANSLATED, draftLanguage: "en", fromSaved: 1 },
    },
  ],
};

const SAVED_LOOKS = LOOKS.flatMap(([language, appearance]) => [
  { language, appearance, typed: ARABIC_ANSWER, picture: "question", known: true },
  { language, appearance, typed: PERSIAN_ANSWER, picture: "unknown", known: false },
]);

for (const { language, appearance, typed, picture, known } of SAVED_LOOKS)
  void test(
    `a saved answer in ${known ? "another language" : "a language nobody knows"} comes as a translated draft beside it (${language}, ${appearance})`,
    LIMIT,
    async () => {
      const turns = turnsIn("en", FORM, [FIRST_ASK, TRANSLATED_ASK, ANSWERED_TURN]);
      const app = await appWith(
        `translated-${picture}-${language}-${appearance}`,
        language,
        turns,
        appearance,
      );
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFill(page, say, FORM, "question");
        await untilEnded(page, "ended");
        const first = page.locator("article").filter({ hasText: ARABIC_QUESTION });
        await first.getByRole("textbox", { name: say("question.answer") }).fill(typed);
        await first.getByRole("checkbox", { name: say("question.save") }).click();
        await first.getByRole("button", { name: say("question.send") }).click();
        const card = page.locator("article").filter({ hasText: WHY });
        await shown(card, { timeout: STEP_MS });
        await untilEnded(page, "ended");
        await setPageSize(page, WIDE);
        const original = card.locator("[data-part=original]");
        await original.scrollIntoViewIfNeeded();
        await shown(original.getByText(typed));
        const note = known ? say("question.translated") : say("question.maybeTranslated");
        await shown(original.getByText(note));
        const answer = card.getByRole("textbox", { name: say("question.answer") });
        assert.equal(await answer.inputValue(), TRANSLATED);
        await answer.scrollIntoViewIfNeeded();
        await attachmentShot(page, join(shots, `${language}-${appearance}-${picture}.png`));
        await card.getByRole("button", { name: say("question.send") }).click();
        await shown(page.locator("article").filter({ hasText: say("ready.filled") }), {
          timeout: STEP_MS,
        });
        assert.equal(await tabPage(app, FORM).locator("#question_why").inputValue(), TRANSLATED);
      } finally {
        await app.close();
      }
    },
  );

void test("no test brought the app to the front", neverInFront);
