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
import { tabPage, turnsIn, untilEnded } from "./fill-steps.ts";
import { FIT_TURN, importCvs, importTurn, STRENGTH } from "./fit-steps.ts";
import { firstTurnCalls, send, stopNote } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { HERE, pairOne } from "./phone-steps.ts";
import { ANSWER, ANSWERED_TURN, ASK_TURN, DRAFT, WHY } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");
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
  return { call, waitsFor, job, untilNothing };
}
type Person = ReturnType<typeof personOn>;

/** A new application page with the person's CVs in the profile and their phone connected. */
async function withPhone(name: string, language: "en" | "ar", turns: readonly object[]) {
  const folder = freshFolder(name);
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns })}\n`);
  const app = await startApp(folder, { language, appearance: "light" }, HERE);
  const say = messagesOf(language);
  const { phone } = await pairOne(app.page, say, folder, "Rana’s phone");
  await app.page.goto("applycalm://app/index.html#workspace/new");
  await importCvs(app.page);
  return { app, say, person: personOn(phone), phone };
}

/** Confirms the site the agent asks about, and gives the application's id. */
async function confirmsSite({ call, waitsFor, job }: Person): Promise<string> {
  const application = await waitsFor("site");
  const { site, company, waits } = await job(application);
  const { host, hostname } = new URL(FORM);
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

void test("the app never came to the front while the tests ran", neverInFront);
