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
import { freshFolder, LIMIT, setPageSize, shown, STEP_MS, watchFront, shownWhen } from "./app.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { counted, countOf, drawn, fieldOf, openFind } from "./find-steps.ts";
import { browserBar, tabPage, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { endings, follows, shownId, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import {
  AFTER_HELD_TURN,
  ANSWER,
  ANSWERED_TURN,
  ASK_TURN,
  ASK_WIDE,
  DRAFT,
  fieldInView,
  firstLineOf,
  HELD,
  HELD_TURN,
  longQuestion,
  TWO_QUESTIONS,
  wayToQuestion,
  WIDE_QUESTION,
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

void test(
  "Answer keeps the first question in view when another question follows it",
  LIMIT,
  async () => {
    const app = await appWith("questions-first", "en", turnsIn("en", FORM, [TWO_QUESTIONS]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await toFill(page, say, FORM);
      await shown(page.getByText("When could you start?", { exact: true }), { timeout: STEP_MS });
      await untilEnded(page, "ended");
      await setPageSize(page, { width: 1280, height: 800 });
      const card = page.locator("article").filter({ hasText: WHY });
      for (const question of [WHY, "When could you start?"]) {
        const name = `${say("question.title")} ${question}`;
        assert.equal(await page.getByRole("button", { name, exact: true }).count(), 1, name);
      }
      await card.getByRole("heading").getByRole("button").click();
      const feed = page.locator("[data-part=feed]");
      await feed.evaluate((box) => {
        box.scrollTop = box.scrollHeight;
      });
      await drawn(page);
      // The first card is folded, and the Send of the second is the filled button in view.
      const way = wayToQuestion(page, say);
      await shown(way.and(page.locator(":not(.bg-action)")));
      await way.click();
      await drawn(page);
      assert.ok(
        await card.getByRole("textbox").evaluate((field) => {
          const view = field.closest("[data-part=feed]")?.getBoundingClientRect();
          const rect = field.getBoundingClientRect();
          return (
            field === document.activeElement &&
            view &&
            rect.top >= view.top &&
            rect.bottom <= view.bottom
          );
        }),
      );
      await openFind(page, say);
      await fieldOf(page, say).fill(say("question.title"));
      await drawn(page);
      assert.equal((await countOf(page)).of, 2);
    } finally {
      await app.close();
    }
  },
);

for (const language of ["en", "ar"] as const) {
  void test(`in ${language}, a wide word fits before and after answering`, LIMIT, async () => {
    const turns = turnsIn(language, FORM, [ASK_WIDE, AFTER_HELD_TURN]);
    const app = await appWith(`questions-long-${language}`, language, turns);
    const say = messagesOf(language);
    try {
      const { page } = app;
      await toFill(page, say, FORM);
      const card = page.locator("article").filter({ hasText: WIDE_QUESTION });
      await shown(card, { timeout: STEP_MS });
      await untilEnded(page, "ended");
      const toggle = card.getByRole("heading").getByRole("button");
      const find = async (phrase: string) => {
        await fieldOf(page, say).fill(phrase);
        await counted(page, 1);
        await drawn(page);
        return toggle.getAttribute("aria-expanded");
      };
      await toggle.click();
      await openFind(page, say);
      assert.equal(await find("OrchardLane"), "false");
      assert.equal(await find("Planting"), "true");
      const words = card.getByText(WIDE_QUESTION);
      const fits = () => words.evaluate((text) => text.scrollWidth <= text.clientWidth);
      assert.ok(await fits());
      await page.keyboard.press("Escape");
      const firstLine = await words.evaluate(firstLineOf);
      await toggle.click();
      await openFind(page, say);
      assert.equal(await find(firstLine), "true");
      await page.keyboard.press("Escape");
      await card.getByRole("textbox").fill(ANSWER);
      await card.getByRole("button", { name: say("question.send") }).click();
      await shown(card.getByText(ANSWER), { timeout: STEP_MS });
      await untilEnded(page, "ended");
      await words.scrollIntoViewIfNeeded();
      await attachmentShot(page, join(shots, `${language}-wide-answered.png`));
      assert.ok(await fits(), "The answered question must fit its card");
    } finally {
      await app.close();
    }
  });
}

for (const language of ["en", "ar"] as const) {
  const { question, match, ask } = longQuestion(language);
  void test(
    `in ${language}, folding keeps the draft and Save, and both Find and Answer reopen the question`,
    LIMIT,
    async () => {
      const app = await appWith(
        `question-fold-${language}`,
        language,
        turnsIn(language, FORM, [ask]),
        language === "en" ? "light" : "dark",
      );
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFill(page, say, FORM);
        const card = page.locator("article").filter({ hasText: say("question.title") });
        const words = card.getByText(question);
        await shown(words, { timeout: STEP_MS });
        await untilEnded(page, "ended");
        const toggle = card.getByRole("heading").getByRole("button");
        assert.equal(await toggle.count(), 1);
        assert.equal(await toggle.getAttribute("aria-expanded"), "true");
        const answer = card.getByRole("textbox");
        const save = card.getByRole("checkbox");
        await answer.fill(ANSWER);
        await save.click();
        await setPageSize(page, { width: 960, height: 640 });
        await toggle.press("Space");
        await shown(words);
        assert.equal(await toggle.getAttribute("aria-expanded"), "false");
        assert.equal(await answer.count(), 0);
        assert.equal(await save.count(), 0);
        assert.ok(
          await words.evaluate(
            (node) =>
              node.clientHeight <= Math.ceil(Number.parseFloat(getComputedStyle(node).lineHeight)),
          ),
        );
        await attachmentShot(page, join(shots, `${language}-folded.png`));
        await toggle.press("Enter");
        await shown(answer);
        await drawn(page);
        assert.ok(await answer.evaluate(fieldInView));
        await toggle.click();
        await shown(answer, { state: "hidden" });
        await openFind(page, say);
        await fieldOf(page, say).fill(match);
        await counted(page, 1);
        await shown(answer);
        await page.keyboard.press("Escape");
        await toggle.click();
        await page
          .locator("header")
          .getByRole("button", { name: say("workspace.goToQuestion") })
          .click();
        await shownWhen(page, () => document.activeElement instanceof HTMLTextAreaElement);
        assert.equal(await answer.inputValue(), ANSWER);
        assert.equal(await save.isChecked(), true);
        await attachmentShot(page, join(shots, `${language}-reopened.png`));
      } finally {
        await app.close();
      }
    },
  );
}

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
        assert.equal(await card.getByRole("heading").getByRole("button").count(), 0);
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
        const toggle = card.getByRole("heading").getByRole("button");
        assert.equal(await toggle.count(), 1);
        const save = card.getByRole("checkbox", { name: say("question.save") });
        await save.click();
        await toggle.click();
        await shown(yes, { state: "hidden" });
        await shown(card.getByText(HELD));
        const way = wayToQuestion(page, say);
        await way.click();
        await shownWhen(page, () => document.activeElement?.hasAttribute("data-choice") === true);
        assert.equal(await save.isChecked(), true);
        // Yes and No are outlined, so the header's button stays the filled one with both in view.
        await shown(yes);
        assert.equal(await card.locator("button.bg-action").count(), 0);
        await shown(way.and(page.locator(".bg-action")));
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
