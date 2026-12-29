// The question of several forms (Your turn) where something went another way meanwhile: the forms had
// their answers elsewhere, the page could not read the questions, or an answer is still going again.
// The AI is the scripted stand-in and every employer is made up.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts your-turn-breaks
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { CHANNELS } from "../../src/shared/bridge.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { QUESTIONS as ASKS } from "./approval-asks.ts";
import { askedApp, cardOf, closeForms } from "./approval-steps.ts";
import { attachmentShot, importCvs, importTurn } from "./fit-steps.ts";
import { shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { goTo } from "./sign-steps.ts";
import {
  asksMore,
  asksNotice,
  counts,
  HARBOUR,
  jobShown,
  refusesToKeep,
  said,
  seedForm,
  seedNotice,
  turnPage,
} from "./turn-steps.ts";
import { until } from "./until.ts";
import { ANSWERS, FAILS } from "./wake-words.ts";

const neverInFront = watchFront();
after(closeForms);

// Made-up data only (AGENTS.md, rule 8).
const TYPED = "Two months, or less";
const main = join(import.meta.dirname, "limit-main.ts");
const shots = join(import.meta.dirname, "../../dist/e2e/your-turn-breaks");
mkdirSync(shots, { recursive: true });
const say = messagesOf("en");
const says = (page: Page, words: string) => page.evaluate((told) => console.info(told), words);
const unread = (page: Page) =>
  turnPage(page).getByText(say("turn.together.unread"), { exact: true });
const tryAgain = (page: Page) =>
  turnPage(page).getByRole("button", { name: say("run.tryAgain"), exact: true });

/** Answers questions of an application as its own page does, by their numbers. */
async function answered(page: Page, id: number, numbers: readonly number[]) {
  for (const number of numbers)
    await page.evaluate((given) => window.applycalm.answerQuestion(given), {
      application: String(id),
      number,
      text: "One month",
      save: false,
    });
}

/** Your turn in an app whose calls a test can break, with words typed for three forms. */
async function typedForThree(name: string) {
  const userData = freshFolder(name);
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: [importTurn("en")] })}\n`);
  const app = await startApp(userData, { language: "en", appearance: "light" }, { main });
  const { page } = app;
  await importCvs(page);
  const forms = await seedNotice(userData);
  await seedForm(userData);
  await goTo(page, `#applications/turn/questions/${forms.quarry}`);
  const field = turnPage(page).getByRole("textbox", { name: say("question.answer") });
  await field.fill(TYPED);
  return { app, page, userData, forms, field };
}

/** The same, once those forms had their answers elsewhere and others ask with `drafts`. */
async function answeredElsewhere(name: string, drafts: readonly string[]) {
  const { app, page, userData, forms, field } = await typedForThree(name);
  const waits = (many: number) =>
    until(`${String(many)} forms that ask`, async () =>
      ((await counts(page))["questions"] ?? 0) === many ? true : undefined,
    );
  // Beside a form that is ready the tabs still count the questions, and their card is gone.
  await goTo(page, "#applications/turn/ready");
  await shown(field, { state: "hidden" });
  await answered(page, forms.harbour, [1]);
  await answered(page, forms.quarry, [1, 2]);
  await answered(page, forms.paper, [1]);
  await waits(0);
  for (const draft of drafts) await asksNotice(userData, draft);
  const renamed = { application: String(forms.harbour), name: HARBOUR.role };
  await page.evaluate((input) => window.applycalm.renameApplication(input), renamed);
  await waits(drafts.length);
  return { app, page, field };
}

// Like the earlier forms they agree on no answer, so the page has no other reason to draw the field
// anew.
const APART = ["Two months", "3 weeks"];
for (const [name, drafts, fails] of [
  ["one new form", ["Two months"], false],
  ["several new forms", APART, false],
  ["several new forms after a read that failed", APART, true],
] as const)
  void test(`words for forms answered elsewhere do not come up for ${name}`, LIMIT, async () => {
    const folder = `your-turn-stale-${String(drafts.length)}-${String(fails)}`;
    const { app, page, field } = await answeredElsewhere(folder, drafts);
    try {
      const channel = CHANNELS.getAskedQuestions;
      const answer = await page.evaluate(async () => {
        const all = await window.applycalm.listApplications();
        return window.applycalm.getAskedQuestions(all.map(({ id }) => id));
      });
      if (fails) await says(page, `${FAILS}${channel}`);
      await goTo(page, "#applications/turn/questions");
      if (fails) {
        await shown(unread(page), { timeout: STEP_MS });
        await says(page, `${ANSWERS}${JSON.stringify({ channel, answer })}`);
        await tryAgain(page).click();
        await shown(unread(page), { state: "hidden" });
      }
      await shown(field, { timeout: STEP_MS });
      assert.equal(await field.inputValue(), drafts.length === 1 ? drafts[0] : "");
      const card = turnPage(page).locator("[data-part=shared-question]");
      assert.equal(await card.count(), drafts.length - 1);
    } finally {
      await app.close();
    }
  });

const sendsTo = (page: Page, many: number) =>
  turnPage(page).getByRole("button", {
    name: say("turn.together.send_other", { n: String(many) }),
    exact: true,
  });

void test(
  "nothing beside an answer that goes again can be changed until it is there",
  LIMIT,
  async () => {
    const { app, page, userData, forms, field } = await typedForThree("your-turn-again");
    try {
      await refusesToKeep(userData, forms.harbour, true);
      await sendsTo(page, 3).click();
      await shown(tryAgain(page), { timeout: STEP_MS });
      await shown(field);
      assert.equal(await field.isEnabled(), true);
      // The answer never comes, as this press is still on its way.
      await says(page, `${ANSWERS}${JSON.stringify({ channel: CHANNELS.answerQuestion })}`);
      await tryAgain(page).click();
      await shown(turnPage(page).getByText(say("turn.said.form.trying"), { exact: true }));
      assert.equal(await field.isEnabled(), false);
      const save = turnPage(page).getByRole("checkbox", { name: say("question.save") });
      assert.equal(await save.isEnabled(), false);
    } finally {
      await app.close();
    }
  },
);

void test("a form's own card takes no words while its answer goes again", LIMIT, async () => {
  const { app, page, userData, forms, field } = await typedForThree("your-turn-own-again");
  try {
    await refusesToKeep(userData, forms.harbour, true);
    await sendsTo(page, 3).click();
    await shown(tryAgain(page), { timeout: STEP_MS });
    const harbour = turnPage(page).locator(
      `[data-part=goes-to] [data-application="${String(forms.harbour)}"]`,
    );
    await harbour.getByRole("checkbox").click();
    await turnPage(page)
      .getByRole("button", { name: say("turn.next"), exact: true })
      .click();
    await shown(jobShown(page));
    await field.fill("Six weeks");
    // The answer never comes, as this press is still on its way.
    await says(page, `${ANSWERS}${JSON.stringify({ channel: CHANNELS.answerQuestion })}`);
    await tryAgain(page).click();
    await shown(turnPage(page).getByText(say("turn.said.form.trying"), { exact: true }));
    assert.equal(await field.isEnabled(), false);
    const save = turnPage(page).getByRole("checkbox", { name: say("question.save") });
    assert.equal(await save.isEnabled(), false);
  } finally {
    await app.close();
  }
});

void test("words that went out do not come up for forms that asked meanwhile", LIMIT, async () => {
  const { app, page, userData, forms, field } = await typedForThree("your-turn-late");
  try {
    for (const draft of APART) await asksNotice(userData, draft);
    const renamed = { application: String(forms.harbour), name: HARBOUR.role };
    await page.evaluate((input) => window.applycalm.renameApplication(input), renamed);
    const asking = turnPage(page).locator("[data-part=goes-to] [data-application]");
    await until("the later forms", async () => ((await asking.count()) === 5 ? true : undefined));
    await sendsTo(page, 3).click();
    await until("the later forms alone", async () =>
      (await asking.count()) === APART.length ? true : undefined,
    );
    await shown(field);
    assert.equal(await field.inputValue(), "");
  } finally {
    await app.close();
  }
});

void test(
  "questions that could not be read after an answer leave a way to read them",
  LIMIT,
  async () => {
    const { app, page, userData, forms } = await typedForThree("your-turn-unread");
    try {
      await answered(page, forms.quarry, [2]);
      await shown(sendsTo(page, 3), { timeout: STEP_MS });
      // The page hears of this question only with the answer below, and then cannot read it.
      await asksMore(userData, forms.harbour);
      await says(page, `${FAILS}${CHANNELS.getAskedQuestions}`);
      await sendsTo(page, 3).click();
      await shown(said(page), { timeout: STEP_MS });
      await shown(unread(page), { timeout: STEP_MS });
      assert.equal(await tryAgain(page).count(), 1);
    } finally {
      await app.close();
    }
  },
);

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, an answer the agent waited for no more is not called kept`,
    LIMIT,
    async () => {
      const name = `your-turn-late-${language}`;
      const app = await askedApp(name, [ASKS], { language, appearance, main });
      const { page } = app;
      try {
        await shown(cardOf(page), { timeout: STEP_MS });
        await goTo(page, `#applications/turn/questions/${shownId(page)}`);
        const card = jobShown(page).locator("[data-part=approval]");
        await shown(card, { timeout: STEP_MS });
        await card.getByRole("button", { name: /Warm/ }).click();
        await card.getByRole("textbox").last().fill("made-up");
        const answer = { channel: CHANNELS.answerApproval, answer: false };
        await says(page, `${ANSWERS}${JSON.stringify(answer)}`);
        await card.getByRole("button", { name: app.say("question.send"), exact: true }).click();
        const [head = "", tail = ""] = app.say("turn.said.late", { name: "|" }).split("|");
        await shown(said(page).filter({ hasText: head }).filter({ hasText: tail }));
        await attachmentShot(page, join(shots, `late-${language}.png`));
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
