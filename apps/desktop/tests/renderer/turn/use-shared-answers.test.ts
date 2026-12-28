// One answer that goes to several forms: each says what came of it, one that failed stops no other,
// and it is saved for later once. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { draftOf, sharedDrafts } from "../../../src/renderer/turn/shared-drafts.ts";
import {
  answeredAll,
  answeredForm,
  givenAgain,
  keepsAgain,
  keepsFailed,
} from "../../../src/renderer/turn/use-shared-answers.ts";
import { answers } from "../../../src/renderer/workspace/answer-draft.ts";
import type { AskedQuestion } from "../../../src/shared/asked-questions.ts";
import type { FeedEvent, JobView, QuestionAnswer } from "../../../src/shared/job.ts";
import { at, run, view } from "../workspace/fill-view.ts";

const QUESTION = "What is your notice period?";
const ask = (application: string, more: Partial<AskedQuestion> = {}): AskedQuestion => ({
  application,
  number: 1,
  at: at(5),
  question: QUESTION,
  draft: "",
  same: "notice",
  ...more,
});
const asked = (number = 1): FeedEvent => ({
  kind: "question",
  number,
  question: number === 1 ? QUESTION : "Why here?",
  draft: "",
  saveable: true,
  at: at(5),
});
const answer = (text: string, saved = false): FeedEvent => ({
  kind: "answer",
  number: 1,
  text,
  saved,
  at: at(6),
});

/** Applications that keep what they are sent, save those that `fail`, each with its events. */
function forms(
  feeds: Readonly<Record<string, readonly FeedEvent[]>>,
  { fail = [], more = {} }: { fail?: readonly string[]; more?: Partial<JobView> } = {},
) {
  const events = new Map(Object.entries(feeds).map(([id, feed]) => [id, [...feed]]));
  const sent: QuestionAnswer[] = [];
  return {
    sent,
    calls: {
      answerQuestion: (given: QuestionAnswer) => {
        sent.push(given);
        const feed = events.get(given.application);
        const has = feed?.some(({ kind }) => kind === "answer") === true;
        if (feed === undefined || has || fail.includes(given.application))
          return Promise.reject(new Error("not kept"));
        if ("text" in given) feed.push(answer(given.text, given.save));
        return Promise.resolve();
      },
      getJob: (id: string) => {
        const feed = events.get(id);
        return feed === undefined
          ? Promise.reject(new Error("not read"))
          : Promise.resolve({ ...view([run(feed)], { fillDue: false, turnDue: false }), ...more });
      },
    },
  };
}
const GIVEN = { text: "One month", save: false };

const kept = (next: string) => ({ how: "kept", next, saved: false });

void test("each form says what its agent does next", async () => {
  const came = async (more: Partial<JobView>, ...feed: FeedEvent[]) =>
    answeredForm(forms({ 1: [asked(), ...feed] }, { more }).calls, ask("1"), GIVEN);
  assert.deepEqual(await came({ goingOn: true }), kept("goesOn"));
  assert.deepEqual(await came({ working: true }), kept("goesOn"));
  assert.deepEqual(await came({ goingOn: true, waitsInLine: true }), kept("waits"));
  assert.deepEqual(await came({ goingOn: true }, asked(2)), kept("more"));
  assert.deepEqual(await came({}), kept("nothing"));
});

void test("one that failed, was answered or asks no more says so, and the rest get theirs", async () => {
  const { calls, sent } = forms(
    { 1: [asked()], 2: [asked()], 3: [asked(), answer("Two weeks")], 4: [], 5: [asked()] },
    { fail: ["1", "4"] },
  );
  const to = ["1", "2", "3", "4", "5"].map((id) => ask(id));
  const came = await answeredAll(calls, to, GIVEN);
  assert.deepEqual(
    came.map((one) => [one.ask.application, one.came.how]),
    [
      ["1", "failed"],
      ["2", "kept"],
      ["3", "already"],
      ["4", "gone"],
      ["5", "kept"],
    ],
  );
  assert.equal(sent.length, 5);
});

void test("the same words given elsewhere meanwhile are no answer of this press", async () => {
  const { calls } = forms({ 1: [asked(), answer(GIVEN.text, true)], 2: [asked()] });
  const came = await answeredAll(calls, [ask("1"), ask("2")], { ...GIVEN, save: true });
  assert.deepEqual(
    came.map((one) => one.came),
    [{ how: "already" }, { how: "kept", next: "nothing", saved: true }],
  );
});

void test("it tells how many forms are done after each", async () => {
  const done: number[] = [];
  const { calls } = forms({ 1: [asked()], 2: [asked()] }, { fail: ["1"] });
  await answeredAll(calls, [ask("1"), ask("2")], GIVEN, (many) => done.push(many));
  assert.deepEqual(done, [1, 2]);
});

void test("an answer that was sent is not called unsaved as the read after it fails", async () => {
  const { calls } = forms({ 1: [asked()] });
  const unread = { ...calls, getJob: () => Promise.reject(new Error("not read")) };
  assert.deepEqual(await answeredForm(unread, ask("1"), GIVEN), { how: "unread" });
  const failing = { ...unread, answerQuestion: () => Promise.reject(new Error("not kept")) };
  assert.deepEqual(await answeredForm(failing, ask("1"), GIVEN), { how: "failed" });
});

void test("the answer is saved once, with the first form that keeps it", async () => {
  const { calls, sent } = forms({ 1: [asked()], 2: [asked()], 3: [asked()] }, { fail: ["1"] });
  const to = ["1", "2", "3"].map((id) => ask(id));
  const came = await answeredAll(calls, to, { ...GIVEN, save: true });
  assert.deepEqual(
    sent.map(({ save }) => save),
    [true, true, false],
  );
  assert.deepEqual(
    came.map((one) => one.came.how === "kept" && one.came.saved),
    [false, true, false],
  );
});

void test("a choice goes to each form in that form's own spelling", async () => {
  const { calls, sent } = forms({ 1: [asked()], 2: [asked()] });
  const to = [ask("1", { options: ["Yes", "No"] }), ask("2", { options: ["NO", "YES"] })];
  const came = await answeredAll(calls, to, { text: "Yes", save: false });
  assert.deepEqual(
    sent.map((given) => "text" in given && given.text),
    ["Yes", "YES"],
  );
  assert.ok(came.every((one) => one.came.how === "kept"));
});

const rowOf = (id: string) => ({
  id,
  waiting: "question" as const,
  role: "Map Designer",
  company: "Kestrel Maps",
  status: "needsYou" as const,
  changed: new Date("2026-12-28T10:00:00.000Z"),
});
/** What came of `given` for each form that `failed` or kept it. */
const cameOf = (failed: readonly string[], took: readonly string[], saved: boolean) => {
  const given = { text: "One month", save: true };
  return [
    ...failed.map((id) => ({
      row: rowOf(id),
      ask: ask(id),
      given,
      came: { how: "failed" } as const,
    })),
    ...took.map((id) => ({
      row: rowOf(id),
      ask: ask(id),
      given,
      came: { how: "kept", next: "nothing", saved } as const,
    })),
  ];
};

const NOTICE = "notice";
const FIELD = "field";

void test("a form that failed keeps the words, and asks to save them only while nothing did", () => {
  keepsFailed(NOTICE, cameOf(["21"], ["22"], true));
  assert.deepEqual(answers.get("21/1"), { text: "One month", save: false });
  keepsFailed(NOTICE, cameOf(["23"], [], false));
  assert.deepEqual(answers.get("23/1"), { text: "One month", save: true });
  // Two that failed stay together on the shared card.
  const seen = new Set(["24/1", "25/1"]);
  sharedDrafts.write(NOTICE, seen, "One month", FIELD);
  sharedDrafts.save(NOTICE, seen, true);
  keepsFailed(NOTICE, cameOf(["24", "25"], ["26"], true));
  assert.deepEqual([draftOf(NOTICE)?.text, draftOf(NOTICE)?.save], ["One month", false]);
  sharedDrafts.drop(NOTICE);
});

void test("the own card of a form that failed has the sent words, whatever stood there", () => {
  answers.change("27/1", () => ({ text: "4 weeks", save: false }));
  keepsFailed(NOTICE, cameOf(["27"], ["28"], false));
  assert.equal(givenAgain(ask("27")).text, "One month");
});

void test("Try again sends what is on show now, the words and whether to save them", () => {
  keepsFailed(NOTICE, cameOf(["31"], [], false));
  answers.change("31/1", () => ({ text: " Two months ", save: false }));
  assert.deepEqual(givenAgain(ask("31")), { text: "Two months", save: false });
  // The agent's draft was sent unchanged to two, and the person corrects it on the shared card.
  const failed = cameOf(["32", "33"], [], false);
  keepsFailed(NOTICE, failed);
  assert.deepEqual(givenAgain(ask("32")), { text: "One month", save: true });
  sharedDrafts.write(NOTICE, new Set(), "Two months", FIELD);
  assert.deepEqual(givenAgain(ask("33")), { text: "Two months", save: true });
  // Once one saved it, the other asks for that no more, and its words stay.
  keepsAgain({ ask: ask("32"), came: { how: "kept", next: "nothing", saved: true } });
  assert.deepEqual(givenAgain(ask("33")), { text: "Two months", save: false });
  sharedDrafts.drop(NOTICE);
});
