// The cards a scripted phone answers, as the desktop gives them (ARCHITECTURE §8): the form's
// options, Yes or No, a translated answer, a job board, a frame and Ashby. An answer that comes
// after the computer's changes nothing. The AI is the scripted stand-in, and no page of a real site
// opens. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-cards
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import type { ScriptedPhone } from "../scripted-phone.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { browserBar, choose, handoff, read, tabPage, tabsAt, turnsIn, type } from "./fill-steps.ts";
import { firstTurnCalls, JOB, runsShown, send, siteCard, untilStatus } from "./job-steps.ts";
import { SCREEN, untilOf } from "./phone-hand.ts";
import { choosesCv, confirmsSite, type Person, personOn, withPhone } from "./phone-person.ts";
import {
  AFTER_HELD_TURN,
  ANSWERED_TURN,
  ASK_TURN,
  HELD_TURN,
  HELD,
  WHY,
} from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const FORM = forms.pageUrl("greenhouse");
const BOARD = `${forms.pageUrl("board-posting")}?open`;
const EMPLOYER = forms.pageUrl("employer");
const ON_ASHBY = "https://jobs.ashbyhq.com/orchard-lane/garden-planner-engineer/application";
const submitted = () => forms.requests.filter((request) => request.submit);

const WORK = "Are you legally authorised to work in the country where you would work?";
const SAVED = {
  question: "Why do you want to work with us?",
  answer: "I like helping community garden volunteers use their tools.",
  language: "en",
  draft: "أحب مساعدة المتطوعين في الحدائق المجتمعية على استخدام أدواتهم.",
};
const ask = (question: object) => ({ name: "ac_ask_user", arguments: question });

/** Answers `question` on the phone with what `given` adds, once the agent asks it. */
async function answers(
  { waitsFor, job, call }: Person,
  question: string,
  given: { readonly text: string; readonly save: boolean } | { readonly choice: "yes" | "no" },
) {
  const application = await waitsFor("question");
  const { questions } = await job(application);
  const asked = questions.find((one) => one.question === question);
  assert.ok(asked !== undefined);
  const answer = { application, number: asked.number, save: false, ...given };
  const sent = await call("answerQuestion", answer);
  assert.deepEqual(sent.done && sent.value, { kept: true });
  return { application, asked, answer };
}

/** What the phone's history names, with what each was about. */
const pastOf = async ({ job }: Person, application: string) =>
  (await job(application)).history?.map(({ what, about }) => [what, about]) ?? [];

void test(
  "in ar, a phone answers with an option of the form, and an answer after the computer's changes nothing",
  LIMIT,
  async () => {
    const turns = turnsIn("ar", FORM, [
      { calls: [read, ask({ question: WORK, options: ["Yes", "No"] })] },
      { calls: [read, choose(`${WORK} *`, { answerOf: WORK }), ask({ question: WHY })] },
      ANSWERED_TURN,
    ]);
    const { app, say, person } = await withPhone("phone-options-ar", "ar", turns);
    try {
      const { page } = app;
      await send(page, say, FORM);
      await choosesCv(person, await confirmsSite(person, FORM));
      const no = { text: "No", save: false };
      const { application, asked, answer } = await answers(person, WORK, no);
      assert.deepEqual([asked.options, asked.yesNo], [["Yes", "No"], undefined]);
      // The person at the computer answers the next question before the phone does.
      await person.waitsFor("question");
      const card = page.locator("article").filter({ hasText: WHY });
      await card.getByRole("textbox").fill("The gardens.", { timeout: STEP_MS });
      const waits = await person.job(application);
      await card.getByRole("button", { name: say("question.send") }).click();
      await person.waitsFor("ready");
      const number = waits.questions[0]?.number ?? 0;
      const late = await person.call("answerQuestion", { ...answer, number, text: "Late" });
      assert.equal(late.done, false);
      const form = tabPage(app, FORM);
      assert.equal(await form.locator("#question_authorized").inputValue(), "0");
      assert.equal(await form.locator("#question_why").inputValue(), "The gardens.");
      const past = await pastOf(person, application);
      assert.deepEqual(past.slice(-5), [
        ["answered", WORK],
        ["filled", undefined],
        ["answered", WHY],
        ["filled", undefined],
        ["ready", undefined],
      ]);
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

void test(
  "in ar, a phone answers Yes or No alone where the question takes nothing else",
  LIMIT,
  async () => {
    const turns = turnsIn("ar", FORM, [HELD_TURN, AFTER_HELD_TURN]);
    const { app, say, person } = await withPhone("phone-held-ar", "ar", turns);
    try {
      await send(app.page, say, FORM);
      await choosesCv(person, await confirmsSite(person, FORM));
      const waiting = await person.waitsFor("question");
      const [held] = (await person.job(waiting)).questions;
      assert.deepEqual([held?.question, held?.yesNo, held?.draft], [HELD, true, ""]);
      // Words are refused there, and the question still waits.
      const words = {
        application: waiting,
        number: held?.number ?? 0,
        save: false,
        text: "1234",
      };
      assert.equal((await person.call("answerQuestion", words)).done, false);
      await answers(person, HELD, { choice: "yes" });
      await person.waitsFor("ready");
      const card = app.page.locator("article").filter({ hasText: HELD });
      // The answer is in the question's language, as the form takes it, whatever the app's is.
      await shown(card.getByText("Yes", { exact: true }), { timeout: STEP_MS });
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

void test("in ar, a phone sees the saved answer that a draft translates", LIMIT, async () => {
  const translated = {
    question: WHY,
    draft: SAVED.draft,
    draftLanguage: "ar",
    fromSaved: 1,
  };
  const turns = turnsIn("ar", FORM, [
    { calls: [...ASK_TURN.calls.slice(0, -2), ask({ question: SAVED.question })] },
    { calls: [{ name: "ac_qa_lookup", arguments: { question: "" } }, ask(translated)] },
    ANSWERED_TURN,
  ]);
  const { app, say, person } = await withPhone("phone-original-ar", "ar", turns);
  try {
    await send(app.page, say, FORM);
    await choosesCv(person, await confirmsSite(person, FORM));
    await answers(person, SAVED.question, { text: SAVED.answer, save: true });
    await person.untilNothing();
    const { asked } = await answers(person, WHY, { text: SAVED.draft, save: false });
    assert.equal(asked.draft, SAVED.draft);
    assert.deepEqual(asked.original, { text: SAVED.answer, language: SAVED.language });
    await person.waitsFor("ready");
    const typed = tabPage(app, FORM).locator("#question_why");
    assert.equal(await typed.inputValue(), SAVED.draft);
    assert.deepEqual(submitted(), []);
  } finally {
    await app.close();
  }
});

/** The turn that proposes the board's own form at `link`, with the signs of a portal it saw there. */
const boardTurn = (link: string, portalSigns: readonly string[] = []) => ({
  calls: [
    { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } },
    read,
    { name: "ac_job_record", arguments: JOB },
    {
      name: "ac_route_propose",
      arguments: {
        kind: "board_form",
        url: link,
        evidence: "The board takes it, with Easy Apply.",
      },
    },
    { name: "ac_site_confirm", arguments: { domain: new URL(link).hostname, portalSigns } },
  ],
});

/** Answers the site the agent asks about, whose card has to say `warned`, once and once too late. */
async function answersSite(
  { waitsFor, job, call }: Person,
  { form, warned, confirmed }: { form: string; warned: object; confirmed: boolean },
) {
  const application = await waitsFor("site");
  const { site } = await job(application);
  assert.ok(site !== null);
  const { address, domain, asked, ...warnings } = site;
  assert.deepEqual([address, domain, warnings], [form, new URL(form).hostname, warned]);
  const answer = { application, domain, asked, confirmed };
  assert.equal((await call("answerSite", answer)).done, true);
  assert.equal((await call("answerSite", { ...answer, confirmed: !confirmed })).done, false);
  return application;
}

void test(
  "a phone reads that a form is on a job board, and its no goes on to the CV",
  LIMIT,
  async () => {
    const turns = turnsIn("en", BOARD, []).with(1, boardTurn(BOARD));
    const { app, say, person } = await withPhone("phone-board", "en", turns);
    try {
      await send(app.page, say, BOARD);
      const board = { form: BOARD, warned: { board: true }, confirmed: false };
      const application = await answersSite(person, board);
      await person.waitsFor("fit");
      await shown(app.page.getByText(say("site.boardRefused"), { exact: true }));
      assert.deepEqual((await pastOf(person, application)).at(-1), ["boardRefused", "127.0.0.1"]);
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a phone's yes to a board the person fills by hand takes no tab from them, and Hand back goes on",
  LIMIT,
  async () => {
    const pack = { answers: [], note: "Attach resume.pdf when you fill the form." };
    const turns = turnsIn("en", BOARD, [
      { calls: [{ name: "ac_pack_prepare", arguments: pack }] },
      { calls: [read, handoff("ready_to_submit", "Read the form.")] },
    ]).with(1, boardTurn(BOARD, ["national_sign_in"]));
    const { app, say, person } = await withPhone("phone-by-hand", "en", turns);
    try {
      const { page } = app;
      await send(page, say, BOARD);
      const portal = page.locator("article").filter({ hasText: say("site.portalQuestion") });
      const byHand = portal.getByRole("button", { name: say("site.boardReject") });
      await byHand.click({ timeout: STEP_MS });
      const application = await person.waitsFor("fit");
      await choosesCv(person, application);
      await person.waitsFor("ready");
      const before = (await runsShown(page)).length;
      // The person fills it in the app's tab and corrects the app at the computer.
      const typed = tabPage(app, BOARD).getByLabel("Search jobs");
      await typed.fill("Garden planner");
      const feed = page.locator("[data-part=feed]");
      await feed.getByRole("button", { name: say("site.portalNotOne"), exact: true }).click();
      await person.waitsFor("site");
      const { site } = await person.job(application);
      assert.ok(site !== null);
      const yes = { application, domain: site.domain, asked: site.asked, confirmed: true };
      assert.equal((await person.call("answerSite", yes)).done, true);
      const back = browserBar(page).getByRole("button", { name: say("browser.handBack") });
      await shown(back, { timeout: STEP_MS });
      await untilStatus(page, "needsYou");
      await person.waitsFor("form");
      assert.equal((await runsShown(page)).length, before);
      // The tab still holds what they typed, so no turn drew it anew.
      assert.equal(await typed.inputValue(), "Garden planner");
      await back.click();
      await person.waitsFor("ready");
      assert.equal((await runsShown(page)).length, before + 1);
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

/** What `phone` hears of the tab on show and of the last picture, and the button of a site card. */
function looksAt(phone: ScriptedPhone) {
  let onShow: { readonly id: number; readonly address: string } | undefined;
  let pictured: number | undefined;
  const person = personOn(phone, (heard) => {
    if (heard.type === "picture") pictured = heard.tab;
    if (heard.type === "browserState")
      onShow = heard.tabs.find(({ id }) => id === heard.shown[0]?.tab);
  });
  const heard = untilOf(person);
  /** Opens the page at `form` that the card of `application` asks about, and waits for its picture. */
  const opens = async (application: string, form: string) => {
    const { site } = await person.job(application);
    assert.ok(site !== null);
    const { domain, asked } = site;
    const opened = await person.call("openAskedSite", { application, domain, asked });
    assert.deepEqual(opened.done && opened.value, true);
    const tab = await heard(() => (onShow?.address === form ? onShow.id : undefined));
    await phone.send({ type: "watch", tab, ...SCREEN });
    await heard(() => pictured === tab || undefined);
    return tab;
  };
  /** Waits until another tab than `tab` is on show. */
  const leaves = (tab: number) =>
    heard(() => (onShow !== undefined && onShow.id !== tab) || undefined);
  return { person, opens, leaves };
}

void test(
  "a phone looks at the site of a job it started, on a computer that showed none",
  LIMIT,
  async () => {
    const { app, phone } = await withPhone("phone-first-look", "en", turnsIn("en", FORM, []));
    try {
      await app.page.evaluate(() => {
        location.hash = "#applications";
      });
      const { person, opens } = looksAt(phone);
      assert.equal((await person.call("startJob", { sent: EMPLOYER })).done, true);
      await opens(await person.waitsFor("site"), FORM);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a phone reads that Ashby saves each answer, turns that site down and gets the next one",
  LIMIT,
  async () => {
    const turns = turnsIn("ar", FORM, []).toSpliced(1, 0, { calls: firstTurnCalls(ON_ASHBY) });
    const { app, say, phone } = await withPhone("phone-ashby", "ar", turns);
    const { person, opens, leaves } = looksAt(phone);
    try {
      await send(app.page, say, EMPLOYER);
      const ashby = { form: ON_ASHBY, warned: { ashby: true }, confirmed: false };
      const application = await answersSite(person, ashby);
      await siteCard(app.page, say, FORM);
      await person.untilNothing();
      // The person looks at that page from the phone while the computer shows another one.
      await app.page.evaluate(() => {
        location.hash = "#applications";
      });
      await person.waitsFor("site");
      const { site } = await person.job(application);
      assert.ok(site !== null);
      const card = { application, domain: site.domain, asked: site.asked };
      const old = await person.call("openAskedSite", {
        ...card,
        asked: "2026-12-01T08:00:00.000Z",
      });
      assert.deepEqual(old.done && old.value, false);
      assert.equal(tabsAt(app.page, FORM), 0);
      const tab = await opens(application, FORM);
      // The page stays while the phone holds it, wherever the person at the computer goes.
      assert.equal((await person.call("takeControl", { tab })).done, true);
      await app.page.evaluate(() => {
        location.hash = "#cv";
      });
      await shown(app.page.locator('[data-screen="cv"]'));
      assert.equal(tabsAt(app.page, FORM), 1);
      await phone.send({ type: "unwatch" });
      assert.equal(await confirmsSite(person, FORM), application);
      await choosesCv(person, application);
      // The agent fills in its own tab, so that one comes back on show.
      await leaves(tab);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a phone confirms the site of a frame inside the form, and the agent fills there",
  LIMIT,
  async () => {
    const name = type("First name *", "Rana");
    const ready = handoff("ready_to_submit", "First name is filled. Read the form.");
    const turns = turnsIn("en", EMPLOYER, [
      { calls: [read, name] },
      { calls: [read, name, ready] },
    ]);
    const { app, say, person } = await withPhone("phone-frame", "en", turns);
    try {
      await send(app.page, say, EMPLOYER);
      await choosesCv(person, await confirmsSite(person, EMPLOYER));
      const board = new URL("/greenhouse", EMPLOYER);
      board.hostname = "localhost";
      const frame = { form: board.href, warned: { framed: true }, confirmed: true };
      const application = await answersSite(person, frame);
      await person.waitsFor("ready");
      const past = await pastOf(person, application);
      assert.deepEqual(past.slice(-3), [
        ["framedConfirmed", "localhost"],
        ["filled", undefined],
        ["ready", undefined],
      ]);
      const field = tabPage(app, EMPLOYER)
        .frameLocator('iframe[title="Application form"]')
        .locator("#first_name");
      assert.equal(await field.inputValue({ timeout: STEP_MS }), "Rana");
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
