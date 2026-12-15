// The question cards in the real app (PRD, Journey B step 7): the fill turn asks the person what
// the profile does not answer and ends on the card, the person answers and saves it, and the next
// fill turn types their answer, which it reads in the turn's task, and hands over a ready form.
// Claude chose these while the owner was away (Questions 15).
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, STEP_MS, watchFront, shownWhen } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { browserBar, tabPage, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { endings, follows, shownId, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import {
  AFTER_HELD_TURN,
  ANSWER,
  ANSWERED_TURN,
  ASK_TURN,
  DRAFT,
  HELD,
  HELD_TURN,
  WHY,
} from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("greenhouse");
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "questions");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, the agent asks what the profile does not answer, and types the person's answer once they send it`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [ASK_TURN, ANSWERED_TURN]);
      const app = await appWith(`questions-${language}`, language, turns);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFill(page, say, FORM);
        const card = page.locator("article").filter({ hasText: say("question.title") });
        await shown(card.getByText(WHY), { timeout: STEP_MS });
        const answer = card.getByRole("textbox", { name: say("question.answer") });
        assert.equal(await answer.inputValue(), DRAFT);
        await untilEnded(page, "ended");
        // The application waits on the person's answer, and no fill is due before it.
        const [waiting] = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(waiting?.status, "needsYou");
        const bar = browserBar(page);
        assert.equal(await bar.getByRole("button", { name: say("browser.handBack") }).count(), 0);
        const header = page.locator("header");
        await header.getByRole("button", { name: say("workspace.goToQuestion") }).click();
        await shownWhen(page, () => document.activeElement instanceof HTMLTextAreaElement);
        await answer.fill(ANSWER);
        await card.getByRole("checkbox", { name: say("question.save") }).click();
        await card.getByRole("button", { name: say("question.send") }).click();
        const ready = page.locator("article").filter({ hasText: say("ready.filled") });
        await shown(ready, { timeout: STEP_MS });
        // Four fields once each, three of them the profile's facts, and the person's answer.
        const figure = (value: number) => new Intl.NumberFormat(language).format(value);
        assert.deepEqual(await ready.locator("dd").allTextContents(), [4, 3, 0, 1].map(figure));
        await shown(card.getByText(ANSWER));
        await shown(card.getByText(say("question.saved")));
        await untilEnded(page, "ended");
        // The application's folder keeps the answer given (ARCHITECTURE §6.1).
        const applications = join(app.userData, "workspace", "applications");
        const [dir = ""] = readdirSync(applications);
        assert.deepEqual(
          JSON.parse(readFileSync(join(applications, dir, "answers.json"), "utf8")),
          [{ question: WHY, answer: ANSWER }],
        );
        const tab = tabPage(app, FORM);
        assert.equal(await tab.locator("#question_why").inputValue(), ANSWER);
        const [application] = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(application?.status, "ready");
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "in en, an answer sent while the asking turn still works waits for its end, and the fill goes on with it",
  LIMIT,
  async () => {
    // The asking turn ends only once the test makes this file, after the person's answer.
    const cue = join(freshFolder("questions-cue"), "ask-ends");
    const turns = turnsIn("en", FORM, [{ ...ASK_TURN, endsWhen: cue }, ANSWERED_TURN]);
    const app = await appWith("questions-while-ending", "en", turns);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say, FORM);
      await untilKind(page, "question");
      // While a turn works, the page draws no card its other tools added (Next 43), so the answer
      // goes through the page's bridge, as the card's Send sends it.
      await page.evaluate((answer) => window.applycalm.answerQuestion(answer), {
        application: shownId(page),
        number: 1,
        text: ANSWER,
        save: false,
      });
      assert.equal((await endings(page)).at(-1), "working");
      writeFileSync(cue, "");
      const ready = page.locator("article").filter({ hasText: say("ready.filled") });
      await shown(ready, { timeout: STEP_MS });
      await untilEnded(page, "ended");
      assert.equal(await tabPage(app, FORM).locator("#question_why").inputValue(), ANSWER);
      assert.deepEqual((await endings(page)).slice(-2), ["ended", "ended"]);
      assert.deepEqual(
        forms.requests.filter((request) => request.submit),
        [],
      );
    } finally {
      await app.close();
    }
  },
);

const WORDS = "Your profile does not say why Orchard Lane, so I asked you.";

void test(
  "in en, the agent's words after its question show below the card, and the person's answer still goes on with the fill",
  LIMIT,
  async () => {
    const turns = turnsIn("en", FORM, [{ ...ASK_TURN, says: WORDS }, ANSWERED_TURN]);
    const app = await appWith("questions-words", "en", turns);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say, FORM);
      await shown(page.getByText(WORDS, { exact: true }), { timeout: STEP_MS });
      await untilEnded(page, "ended");
      assert.equal(await follows(page, WHY, WORDS), true);
      const card = page.locator("article").filter({ hasText: say("question.title") });
      await card.getByRole("textbox", { name: say("question.answer") }).fill(ANSWER);
      await card.getByRole("button", { name: say("question.send") }).click();
      await shown(page.locator("article").filter({ hasText: say("ready.filled") }), {
        timeout: STEP_MS,
      });
      assert.equal(await tabPage(app, FORM).locator("#question_why").inputValue(), ANSWER);
    } finally {
      await app.close();
    }
  },
);

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a held question takes Yes or No alone, kept in the words of the form's language`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [HELD_TURN, AFTER_HELD_TURN]);
      const app = await appWith(`questions-held-${language}`, language, turns);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFill(page, say, FORM);
        const card = page.locator("article").filter({ hasText: say("question.title") });
        await shown(card.getByText(HELD), { timeout: STEP_MS });
        await untilEnded(page, "ended");
        // No words of an answer, the agent's draft among them, could give the field it holds.
        assert.equal(await card.getByRole("textbox").count(), 0);
        assert.equal(await card.getByText("issued in 2030").count(), 0);
        const yes = card.getByRole("button", { name: say("question.yes"), exact: true });
        await shown(card.getByRole("button", { name: say("question.no"), exact: true }));
        await page
          .locator("header")
          .getByRole("button", { name: say("workspace.goToQuestion") })
          .click();
        await shownWhen(page, () => document.activeElement?.hasAttribute("data-choice") === true);
        await card.getByRole("checkbox", { name: say("question.save") }).click();
        await page.screenshot({ path: join(shots, `${language}-held.png`) });
        await yes.click();
        await shown(page.locator("article").filter({ hasText: say("ready.filled") }), {
          timeout: STEP_MS,
        });
        // The answer is in the words of the form's language, whatever the app's language is, and
        // the answered card has no buttons left, so the "Yes" found is the answer's.
        assert.equal(await yes.count(), 0);
        await shown(card.getByText("Yes", { exact: true }));
        await shown(card.getByText(say("question.saved")));
        await card.scrollIntoViewIfNeeded();
        await page.screenshot({ path: join(shots, `${language}-held-answered.png`) });
        await untilEnded(page, "ended");
        const applications = join(app.userData, "workspace", "applications");
        const [dir = ""] = readdirSync(applications);
        assert.deepEqual(
          JSON.parse(readFileSync(join(applications, dir, "answers.json"), "utf8")),
          [{ question: HELD, answer: "Yes" }],
        );
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a Yes kept while answers.json cannot be written shows on its card, with no buttons left",
  LIMIT,
  async () => {
    const turns = turnsIn("en", FORM, [HELD_TURN, AFTER_HELD_TURN]);
    const app = await appWith("questions-held-unwritten", "en", turns);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say, FORM);
      const card = page.locator("article").filter({ hasText: say("question.title") });
      await shown(card.getByText(HELD), { timeout: STEP_MS });
      await untilEnded(page, "ended");
      // A folder where the file goes: the answer is kept, and its file is not written.
      const applications = join(app.userData, "workspace", "applications");
      const [dir = ""] = readdirSync(applications);
      assert.notEqual(dir, "");
      const file = join(applications, dir, "answers.json");
      mkdirSync(file);
      const yes = card.getByRole("button", { name: say("question.yes"), exact: true });
      // The press rises as the page's error, since nothing on the page can do more with it.
      const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
      await yes.click();
      assert.match((await failed).message, /EISDIR/u);
      await shown(yes, { state: "detached", timeout: STEP_MS });
      await shown(card.getByText("Yes", { exact: true }));
      // The write failed: the folder still stands where the file goes.
      assert.ok(statSync(file).isDirectory());
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
