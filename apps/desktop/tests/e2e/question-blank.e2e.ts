import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { choose, handoff, read, tabPage, toFill, turnsIn, type, untilEnded } from "./fill-steps.ts";
import { runsShown, toldData } from "./job-steps.ts";
import { drawnPng } from "./picture-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { ANSWER, WHY } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const form = forms.pageUrl("greenhouse");
const shots = join(import.meta.dirname, "../../dist/e2e/question-blank");
mkdirSync(shots, { recursive: true });

const question = "Gender";
const decline = "Decline to self-identify";
const options = ["Male", "Female", decline];
const ask = {
  calls: [
    read,
    { name: "ac_qa_lookup", arguments: { question } },
    { name: "ac_ask_user", arguments: { question, options, optionalDemographic: true } },
  ],
};
const ready = handoff("ready_to_submit", "Check the form before you submit.");

function exported(folder: string): unknown {
  const applications = join(folder, "workspace", "applications");
  const [dir = ""] = readdirSync(applications);
  return JSON.parse(readFileSync(join(applications, dir, "answers.json"), "utf8"));
}

async function attachDraft(page: Page, card: Locator) {
  const name = "unsent-note.png";
  const buffer = Buffer.from(await drawnPng(page, "A note for the draft"));
  await card
    .locator("[data-part=attach-input]")
    .setInputFiles({ name, mimeType: "image/png", buffer });
  await shown(card.getByRole("img", { name }), { timeout: STEP_MS });
}

// The app can finish reading a file or sending a decision before the test reads the card.
const whileDisabled = (leave: Locator) =>
  leave.evaluateHandle((button) => {
    const card = button.closest("form");
    if (!card) throw new Error("The question has no form");
    const state = { busy: false, send: "", title: "" };
    const observer = new MutationObserver(() => {
      if (!button.matches(":disabled")) return;
      state.busy = button.ariaBusy === "true";
      state.title = button.getAttribute("title") ?? "";
      state.send = card.querySelector("button[type=submit]")?.textContent ?? "";
      observer.disconnect();
    });
    observer.observe(card, { subtree: true, attributes: true, attributeFilter: ["disabled"] });
    return state;
  });

async function leaveWithDraft(page: Page, gender: Locator, say: Say) {
  await setPageSize(page, { width: 960, height: 640 });
  const leave = gender.getByRole("button", { name: say("question.leaveBlank"), exact: true });
  await leave.scrollIntoViewIfNeeded();
  await shown(leave);
  await gender.getByRole("textbox").fill("Unsaved draft");
  const reading = await whileDisabled(leave);
  await attachDraft(page, gender);
  await gender.getByRole("checkbox", { name: say("question.save") }).check();
  const pending = await whileDisabled(leave);
  await leave.press("Enter");
  const settled = page.locator("article").filter({ hasText: say("question.leftBlank") });
  await shown(settled, { timeout: STEP_MS });
  const hint = (await reading.jsonValue()).title;
  const times = await settled.locator("time").count();
  assert.deepEqual({ hint, times }, { hint: say("composer.off.reading"), times: 1 });
  assert.deepEqual(await pending.jsonValue(), {
    busy: true,
    send: say("question.send"),
    title: "",
  });
  await reading.dispose();
  await pending.dispose();
  assert.equal(await settled.getByText("Unsaved draft").count(), 0);
  assert.equal(await settled.locator("[data-part=answer-files]").count(), 0);
}

for (const language of ["en", "ar"] as const) {
  void test(
    `leaving a voluntary question blank in ${language} sends no answer to the form`,
    LIMIT,
    async () => {
      const also = { name: "ac_ask_user", arguments: { question: WHY } };
      const resume = { calls: [read, type(`${WHY} *`, { answerOf: WHY }), ready] };
      const turns = turnsIn(language, form, [{ calls: [...ask.calls, also] }, resume]);
      const theme = language === "en" ? "light" : "dark";
      const app = await appWith(`blank-${language}`, language, turns, theme);
      const { page } = app;
      const say = messagesOf(language);
      try {
        await toFill(page, say, form, "question");
        const gender = page.locator("article").filter({ hasText: decline });
        const why = page.locator("article").filter({ hasText: WHY });
        await shown(why, { timeout: STEP_MS });
        await untilEnded(page, "ended");
        await gender.scrollIntoViewIfNeeded();
        await shown(gender);
        await attachmentShot(page, join(shots, `${language}-question.png`));
        const events = (await runsShown(page)).flatMap((run) => run.events);
        assert.ok(events.some((event) => event.kind === "question" && event.optionalDemographic));
        const blank = { name: say("question.leaveBlank"), exact: true };
        assert.equal(await why.getByRole("button", blank).count(), 0);
        await leaveWithDraft(page, gender, say);
        assert.deepEqual(exported(app.userData), []);
        await why.getByRole("textbox").fill(ANSWER);
        await why.getByRole("button", { name: say("question.send") }).click();
        await shown(page.getByText(say("ready.filled"), { exact: true }), { timeout: STEP_MS });
        const tab = tabPage(app, form);
        assert.equal(await tab.locator("#gender").inputValue(), "");
        assert.equal(await tab.locator("#question_why").inputValue(), ANSWER);
        const task = toldData(app.userData).at(-1) ?? "";
        assert.ok(task.includes(JSON.stringify({ question, blank: true })));
        assert.doesNotMatch(task, /Unsaved draft|unsent-note\.png|Leave blank|اتركه فارغًا/);
        assert.deepEqual(exported(app.userData), [{ question: WHY, answer: ANSWER }]);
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

void test("the form's own refusal selects an option and goes into the record", LIMIT, async () => {
  const resume = { calls: [read, choose(question, { answerOf: question }), ready] };
  const app = await appWith("decline-option", "en", turnsIn("en", form, [ask, resume]));
  const { page } = app;
  const say = messagesOf("en");
  try {
    await toFill(page, say, form, "question");
    const option = page.getByRole("button", { name: decline, exact: true });
    await shown(option, { timeout: STEP_MS });
    await untilEnded(page, "ended");
    await option.click();
    await shown(page.getByText(say("ready.filled"), { exact: true }), { timeout: STEP_MS });
    assert.equal(await tabPage(app, form).locator("#gender").inputValue(), "3");
    assert.deepEqual(exported(app.userData), [{ question, answer: decline }]);
    assert.deepEqual(
      forms.requests.filter((request) => request.submit),
      [],
    );
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
