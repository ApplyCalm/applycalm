// A scripted phone the person allowed does their part of an application while the desktop shows it
// (ARCHITECTURE §8): it hears what waits, answers each card and never submits. Calls a phone may
// not make change nothing. The AI is the scripted stand-in. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-calls
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { PhoneJob } from "@applycalm/core/phone-link/job";
import type { CallName, NeedsYou } from "@applycalm/core/phone-link/messages";
import { Schema } from "effect";
import type { ScriptedPhone } from "../scripted-phone.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { COMMAND, QUESTIONS } from "./approval-asks.ts";
import { asking, cardOf, closeForms, keptAnswers } from "./approval-steps.ts";
import {
  choose,
  handoff,
  read as readPage,
  tabPage,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { FIT_TURN, importCvs, importTurn, STRENGTH } from "./fit-steps.ts";
import { firstTurnCalls, heard as told, send, stopNote } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { HERE, pairOne } from "./phone-steps.ts";
import { ANSWER, ANSWERED_TURN, ASK_TURN, DRAFT, WHY } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
  await closeForms();
});
const FORM = forms.pageUrl("greenhouse");
/** A form whose own script sends it once a start date is chosen, so ApplyCalm holds it. */
const SENDS = forms.pageUrl("choice-posts-here");
const readJob = Schema.decodeUnknownSync(PhoneJob);
const readText = Schema.decodeUnknownSync(Schema.String);
const submitted = () => forms.requests.filter((request) => request.submit);

/** The person on `phone`: what they hear waits on them, and what they call. */
function personOn(phone: ScriptedPhone) {
  let needs: NeedsYou["waiting"] = [];
  let calls = 0;
  const hear = async () => {
    const heard = await phone.next();
    if (heard.type === "needsYou") needs = heard.waiting;
    return heard;
  };
  const call = async (name: CallName, input?: Schema.Json) => {
    calls += 1;
    const id = calls;
    await phone.send({ type: "call", id, name, ...(input === undefined ? {} : { input }) });
    for (;;) {
      const heard = await hear();
      assert.notEqual(heard.type, "closed");
      if (heard.type === "answer" && heard.id === id) return heard;
    }
  };
  /** Reads the application once it waits on the person for `kind`. */
  const waitsFor = async (kind: NeedsYou["waiting"][number]["kind"]) => {
    for (;;) {
      const [first] = needs;
      if (first?.kind === kind) return first.application;
      assert.notEqual((await hear()).type, "closed");
    }
  };
  const job = async (application: string) => {
    const read = await call("getJob", application);
    assert.ok(read.done);
    return readJob(read.value);
  };
  /** Waits until nothing waits on the person. */
  const untilNothing = async () => {
    while (needs.length > 0) assert.notEqual((await hear()).type, "closed");
  };
  return { call, waitsFor, job, untilNothing, waiting: () => needs };
}
type Person = ReturnType<typeof personOn>;

/** A new application page with the person's CVs in the profile and their phone connected. */
async function withPhone(
  name: string,
  language: "en" | "ar",
  turns: readonly object[],
  ownSetup = false,
) {
  const folder = freshFolder(name);
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns })}\n`);
  const app = await startApp(folder, { language, appearance: "light", ownSetup }, HERE);
  const say = messagesOf(language);
  const { phone } = await pairOne(app.page, say, folder, "Rana’s phone");
  await app.page.goto("applycalm://app/index.html#workspace/new");
  await importCvs(app.page);
  return { app, say, person: personOn(phone), phone, folder };
}

/** Confirms the site the agent asks about, and gives the application's id. */
async function confirmsSite({ call, waitsFor, job }: Person, form = FORM): Promise<string> {
  const application = await waitsFor("site");
  const { site, company, waits } = await job(application);
  const { host, hostname } = new URL(form);
  assert.ok(site !== null);
  assert.ok(site.address.includes(host));
  assert.deepEqual([company, waits, site.domain], ["Orchard Lane", "site", hostname]);
  const { domain, asked } = site;
  const answer = { application, domain, asked, confirmed: true };
  assert.equal((await call("answerSite", answer)).done, true);
  return application;
}

/** Chooses the CV the agent proposes, and approves its changes. */
async function choosesCv({ call, waitsFor, job }: Person, application: string): Promise<void> {
  await waitsFor("fit");
  const { fit } = await job(application);
  assert.deepEqual([fit?.strengths, fit?.cvs.length], [[STRENGTH], 2]);
  const cv = fit?.proposed ?? "";
  const choice = { application, cv, language: fit?.language ?? "" };
  assert.equal((await call("chooseCv", choice)).done, true);
  await waitsFor("cvChanges");
  const { cvChanges, cvSaved } = await job(application);
  assert.equal(cvSaved, false);
  const lines = cvChanges?.sections.flatMap((section) => section.lines) ?? [];
  const kept = [...new Set(lines.flatMap(({ change }) => (change ? [change.index] : [])))];
  assert.ok(kept.length > 0);
  // A CV that is not the one they read is not approved.
  const stale = { application, kept, revision: "0".repeat(64) };
  const refused = await call("approveCv", stale);
  assert.deepEqual([refused.done, refused.done && refused.value], [true, false]);
  const approved = await call("approveCv", { ...stale, revision: cvChanges?.revision ?? "" });
  assert.deepEqual([approved.done, approved.done && approved.value], [true, true]);
}

/** Every call that would let a phone do what the person does in the tab, or more than its list. */
async function triesMore({ call, job }: Person, page: Page, application: string): Promise<void> {
  // The turn that asked cleans up after its end is saved, which the two reads would show.
  await shownWhen(
    page,
    async ({ id }) => {
      const { working, goingOn } = await window.applycalm.getJob(String(id));
      return !working && !goingOn;
    },
    { id: application },
  );
  const [before, seen] = [
    await job(application),
    await page.evaluate((id) => window.applycalm.getJob(id), application),
  ];
  const tries: readonly (readonly [CallName, Schema.Json?])[] = [
    ["takeControl"],
    ["handBack", application],
    ["sendHeldForm", { application, form: randomUUID() }],
    ["goBack"],
    ["goForward"],
    ["reload"],
    ["showTab", 1],
    ["moveApplication", { application, status: "archived" }],
    ["answerQuestion", { application, number: 1, text: "", save: false }],
  ];
  for (const [name, input] of tries) assert.equal((await call(name, input)).done, false, name);
  assert.deepEqual(await job(application), before);
  assert.deepEqual(await page.evaluate((id) => window.applycalm.getJob(id), application), seen);
}

void test(
  "a phone answers each card an application waits with, and the desktop goes on up to Submit",
  LIMIT,
  async () => {
    const turns = turnsIn("en", FORM, [ASK_TURN, ANSWERED_TURN]);
    const { app, say, person } = await withPhone("phone-calls", "en", turns);
    try {
      const { page } = app;
      const { call, waitsFor, job, untilNothing } = person;
      await send(page, say, FORM);
      const application = await confirmsSite(person);
      await choosesCv(person, application);
      await waitsFor("question");
      await untilEnded(page, "ended");
      const { questions } = await job(application);
      assert.deepEqual(
        questions.map(({ question, draft }) => [question, draft]),
        [[WHY, DRAFT]],
      );
      await triesMore(person, page, application);
      const number = questions[0]?.number ?? 0;
      const answered = await call("answerQuestion", {
        application,
        number,
        text: ANSWER,
        save: false,
      });
      assert.deepEqual(answered.done && answered.value, { kept: true });
      // The desktop goes on by itself: it types the answer and hands the form over.
      await waitsFor("ready");
      const ready = page.locator("article").filter({ hasText: say("ready.filled") });
      await shown(ready, { timeout: STEP_MS });
      await shown(page.locator("article").filter({ hasText: WHY }).getByText(ANSWER));
      assert.equal(await tabPage(app, FORM).locator("#question_why").inputValue(), ANSWER);
      const { cvSaved, questions: left } = await job(application);
      assert.deepEqual([cvSaved, left], [true, []]);
      const saved = await call("savedCvPdf", application);
      const pdf = Buffer.from(readText(saved.done && saved.value), "base64");
      assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
      // Submit is the person's, in the tab, and nothing the phone did pressed it.
      assert.deepEqual(submitted(), []);
      const marked = await call("moveApplication", { application, status: "applied" });
      assert.equal(marked.done && marked.value, true);
      await untilNothing();
      const [listed] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(listed?.status, "applied");
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a phone stops the agent, starts it again and skips the job, and does nothing once it is removed",
  LIMIT,
  async () => {
    const cue = join(freshFolder("phone-stops-cue"), "never");
    const turns = [
      importTurn("ar"),
      { calls: firstTurnCalls(FORM).slice(0, 1), endsWhen: cue },
      { calls: firstTurnCalls(FORM) },
      FIT_TURN,
    ];
    const { app, say, person, phone } = await withPhone("phone-stops", "ar", turns);
    try {
      const { page } = app;
      const { call, waitsFor, job, untilNothing } = person;
      await send(page, say, FORM);
      const working = page.getByRole("button", { name: say("composer.stop"), exact: true });
      await shown(working, { timeout: STEP_MS });
      const [listed] = await page.evaluate(() => window.applycalm.listApplications());
      const application = listed?.id ?? "";
      const { busy, turn, retry } = await job(application);
      assert.deepEqual([busy, retry], [true, null]);
      // A press that came late, for another turn, stops nothing.
      assert.equal((await call("stopJob", { application, turnId: (turn ?? 0) + 1 })).done, true);
      assert.equal((await job(application)).turn, turn);
      assert.equal((await call("stopJob", { application, turnId: turn })).done, true);
      await shown(stopNote(page, say), { timeout: STEP_MS });
      const stopped = await job(application);
      assert.deepEqual([stopped.busy, stopped.ended?.reason], [false, "byPerson"]);
      const again = { application, searchModel: stopped.retry?.searchModel ?? null };
      assert.equal((await call("tryJobAgain", again)).done, true);
      assert.equal(await confirmsSite(person), application);
      await waitsFor("fit");
      assert.equal((await call("skipJob", application)).done, true);
      await untilNothing();
      const [skipped] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(skipped?.status, "archived");
      const { phones } = await page.evaluate(() => window.applycalm.getPhones());
      await page.evaluate((id) => window.applycalm.removePhone(id), phones[0]?.id ?? "");
      for (;;) {
        const heard = await phone.next();
        if (heard.type === "closed") break;
        assert.notEqual(heard.type, "answer");
      }
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

/** Takes an application on `form` up to its fill, all from the phone. */
async function fillsFrom(person: Person, page: Page, say: Say, form: string): Promise<string> {
  await send(page, say, form);
  const application = await confirmsSite(person, form);
  await choosesCv(person, application);
  return application;
}

/** A phone's Try again is not there and is refused, though the agent still has the form to fill. */
async function triesInVain({ call, job }: Person, page: Page, application: string) {
  const read = () => page.evaluate((id) => window.applycalm.getJob(id), application);
  await shownWhen(
    page,
    async ({ id }) => {
      const { working, goingOn, turnDue } = await window.applycalm.getJob(String(id));
      return !working && !goingOn && turnDue;
    },
    { id: application },
  );
  const before = await read();
  assert.equal((await job(application)).retry, null);
  assert.equal((await call("tryJobAgain", { application, searchModel: null })).done, false);
  assert.deepEqual(await read(), before);
}

void test(
  "a phone's Try again leaves a form that waits for Send it, though the agent handed nothing over",
  LIMIT,
  async () => {
    const turns = turnsIn("en", SENDS, [{ calls: [readPage, choose("Start date", "March")] }]);
    const { app, say, person } = await withPhone("phone-held", "en", turns);
    try {
      const { page } = app;
      const before = submitted().length;
      const application = await fillsFrom(person, page, say, SENDS);
      const site = new URL(SENDS).host;
      const card = page.getByRole("article").filter({ hasText: say("feed.held", { site }) });
      await shown(card, { timeout: STEP_MS });
      await triesInVain(person, page, application);
      assert.equal(submitted().length, before);
      // The form is still there for the person, whose press sends it once.
      await card.getByRole("button", { name: say("feed.sendIt") }).click();
      await shown(page.getByText(say("feed.heldSent", { site })), { timeout: STEP_MS });
      assert.equal(submitted().length, before + 1);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a phone's Try again leaves a form that is ready to submit, also after the person's message",
  LIMIT,
  async () => {
    const ready = "I filled the form. Read it, then submit.";
    const fill = {
      calls: [readPage, type("First name *", "Rana"), handoff("ready_to_submit", ready)],
    };
    const { app, say, person } = await withPhone("phone-ready", "en", turnsIn("en", FORM, [fill]));
    try {
      const { page } = app;
      const application = await fillsFrom(person, page, say, FORM);
      // The turns before the fill end the same way, so its handoff comes first.
      await person.waitsFor("ready");
      await untilEnded(page, "ended");
      assert.equal((await person.job(application)).retry, null);
      const name = tabPage(app, FORM).locator("#first_name");
      await name.fill("Rana M.");
      await send(page, say, "Is my first name right?");
      await triesInVain(person, page, application);
      assert.equal(await name.inputValue(), "Rana M.");
    } finally {
      await app.close();
    }
  },
);

/** The phone sees that Codex asks for `kind`, and no call it may make answers that. */
async function onlySees(person: Person, page: Page, kind: "approval" | "question") {
  const { call, waitsFor, job, waiting: listed } = person;
  const application = await waitsFor(kind);
  assert.equal(listed()[0]?.onComputer, true);
  const seen = await job(application);
  assert.deepEqual([seen.waits, seen.onComputer, seen.busy], [kind, true, true]);
  assert.deepEqual([seen.questions, seen.retry], [[], null]);
  assert.doesNotMatch(JSON.stringify(seen), /tidy|letters/u);
  const kept = await keptAnswers(page);
  for (const [name, input] of [
    ["answerQuestion", { application, number: 1, text: "Warm", save: false }],
    ["tryJobAgain", { application, searchModel: null }],
    ["handBack", application],
    ["takeControl"],
  ] as const)
    assert.equal((await call(name, input)).done, false, name);
  assert.deepEqual(await job(application), seen);
  assert.equal(await cardOf(page).count(), 1);
  assert.deepEqual(await keptAnswers(page), kept);
  return { application, turnId: seen.turn };
}

/** Presses the yes of the first request once more, as a page would that had not heard it is over. */
const lateYes = (page: Page, application: string) =>
  page.evaluate(async (id) => {
    const { runs } = await window.applycalm.getJob(id);
    const asked = runs.find(({ events }) => events.some(({ kind }) => kind === "approval"));
    if (asked === undefined) throw new Error("No run asked");
    const run = asked.id;
    await window.applycalm.answerApproval(id, { run, number: 1, allowed: true });
  }, application);

void test(
  "a phone sees that Codex asks before it acts, can stop it and try again, and never says yes",
  LIMIT,
  async () => {
    const turns = [
      importTurn("en"),
      { calls: firstTurnCalls(FORM) },
      { ...FIT_TURN, asks: [COMMAND] },
      { ...FIT_TURN, asks: [QUESTIONS] },
    ];
    const { app, say, person, folder } = await withPhone("phone-approvals", "en", turns, true);
    const answers = () => [COMMAND, QUESTIONS].flatMap(({ method }) => told(folder, method));
    try {
      const { page } = app;
      const { call, job, untilNothing } = person;
      await send(page, say, FORM);
      await confirmsSite(person);
      await asking(page, say("approval.command"));
      const { application, turnId } = await onlySees(person, page, "approval");
      assert.deepEqual(answers(), []);
      assert.equal((await call("stopJob", { application, turnId })).done, true);
      await shown(stopNote(page, say), { timeout: STEP_MS });
      assert.equal(await cardOf(page).count(), 0);
      assert.deepEqual(await keptAnswers(page), ["unanswered"]);
      await lateYes(page, application);
      const { retry, onComputer } = await job(application);
      assert.equal(onComputer, undefined);
      const again = { application, searchModel: retry?.searchModel ?? null };
      assert.equal((await call("tryJobAgain", again)).done, true);
      // The new turn asks anew, and nothing the person did before answers it.
      await asking(page, say("approval.questions"));
      await onlySees(person, page, "question");
      const marked = await call("moveApplication", { application, status: "applied" });
      assert.equal(marked.done && marked.value, true);
      await untilNothing();
      await shown(cardOf(page), { state: "detached", timeout: STEP_MS });
      assert.deepEqual(await keptAnswers(page), ["unanswered", "unanswered"]);
      assert.doesNotMatch(JSON.stringify(answers()), /accept|Warm/u);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
