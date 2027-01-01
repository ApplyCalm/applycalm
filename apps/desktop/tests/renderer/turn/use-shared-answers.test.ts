// One answer that goes to several forms: each says what came of it, one that failed stops no other,
// and it is saved for later once. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { begunWith, handOf, stepsOf } from "../../../src/renderer/turn/question-steps.ts";
import { draftOf, sharedDrafts } from "../../../src/renderer/turn/shared-drafts.ts";
import {
  answeredAll,
  answeredForm,
  givenAgain,
  keepsLeft,
  sentAgain,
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
  const second = Promise.withResolvers<undefined>();
  const answerQuestion = async (given: QuestionAnswer) => {
    if (given.application === "2") await second.promise;
    return calls.answerQuestion(given);
  };
  const all = answeredAll({ ...calls, answerQuestion }, [ask("1"), ask("2")], GIVEN, (many) =>
    done.push(many),
  );
  await setImmediate();
  assert.deepEqual(done, [1]);
  second.resolve(undefined);
  await all;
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
    sent.map((given) => ("save" in given ? given.save : undefined)),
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

void test("an exact choice wins over an earlier spelling that folds to the same words", async () => {
  const { calls, sent } = forms({ 1: [asked()], 2: [asked()] });
  const text = "102 hectares";
  const to = [ask("1", { options: [text] }), ask("2", { options: ["102 HECTARES", text] })];
  await answeredAll(calls, to, { text, save: false });
  assert.deepEqual(
    sent.map((given) => "text" in given && given.text),
    [text, text],
  );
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

/** The form with `id` as its answer failed. */
const failedOf = (id: string) => ({
  row: rowOf(id),
  ask: ask(id),
  given: { text: "One month", save: true },
  came: { how: "failed" } as const,
});

const NOTICE = "notice";
const FIELD = "field";
const seenOf = (...ids: string[]) => new Set(ids.map((id) => `${id}/1`));
const forget = () => sharedDrafts.settle(() => true, new Set(), "");

void test("a form that failed keeps the words, and asks to save them only while nothing did", () => {
  keepsLeft(NOTICE, cameOf(["21"], ["22"], true));
  assert.deepEqual(givenAgain(ask("21")), { text: "One month", save: false });
  forget();
  keepsLeft(NOTICE, cameOf(["23", "24"], [], false));
  assert.deepEqual(givenAgain(ask("24")), { text: "One month", save: true });
  forget();
});

void test("the words that were sent stand for a form that failed, whatever its own card holds", () => {
  answers.change("27/1", () => ({ text: "4 weeks", save: false }));
  sharedDrafts.tick(ask("27"), true);
  sharedDrafts.write(NOTICE, seenOf("27", "28"), "One month", FIELD);
  keepsLeft(NOTICE, cameOf(["27"], ["28"], false));
  assert.equal(givenAgain(ask("27")).text, "One month");
  forget();
});

void test("Try again sends what is on show now, the words and whether to save them", () => {
  const [one, other] = [ask("32", { draft: "4 weeks" }), ask("33", { draft: "3 weeks" })];
  // The person brought it from the own card of the first as the agent wrote it.
  sharedDrafts.together(one, [one, other]);
  assert.equal(givenAgain(other).text, "4 weeks");
  sharedDrafts.write(NOTICE, new Set(), "One month", FIELD);
  keepsLeft(NOTICE, cameOf(["32", "33"], [], false));
  sharedDrafts.write(NOTICE, new Set(), " Two months ", FIELD);
  sharedDrafts.save(NOTICE, new Set(), true);
  assert.deepEqual(givenAgain(one), { text: "Two months", save: true });
  // Once one saved it, the other asks for that no more, and its words stay.
  keepsLeft(NOTICE, cameOf([], ["32"], true));
  assert.deepEqual(givenAgain(other), { text: "Two months", save: false });
  sharedDrafts.tick(other, false);
  assert.deepEqual(givenAgain(other), { text: "3 weeks", save: false });
  forget();
});

void test("other words that one form saved leave the shared ones to be saved", async () => {
  keepsLeft(NOTICE, cameOf(["34", "35"], [], false));
  sharedDrafts.write(NOTICE, new Set(), "Six weeks", FIELD);
  sharedDrafts.save(NOTICE, new Set(), true);
  sharedDrafts.tick(ask("34"), false);
  // The first goes again from its own card.
  answers.change("34/1", () => ({ text: "One month", save: true }));
  const { calls, sent } = forms({ 34: [asked()] });
  await sentAgain(calls, failedOf("34"));
  assert.deepEqual(sent, [{ application: "34", number: 1, text: "One month", save: true }]);
  assert.deepEqual(givenAgain(ask("35")), { text: "Six weeks", save: true });
  forget();
});

void test("an own answer that fails again takes no other shared answer's place", async () => {
  answers.change("38/1", () => ({ text: "Four weeks", save: true }));
  // Two forms that asked since agree on a draft, and the person chose only to save it.
  sharedDrafts.save(NOTICE, seenOf("39", "40"), true);
  const { calls } = forms({ 38: [asked()] }, { fail: ["38"] });
  assert.equal((await sentAgain(calls, failedOf("38"))).came.how, "failed");
  const later = ask("39", { draft: "Two months" });
  assert.deepEqual(givenAgain(later), { text: "Two months", save: true });
  assert.deepEqual(givenAgain(ask("38")), { text: "Four weeks", save: true });
  forget();
});

void test("the shared words that one form saved are saved once, also when the list heard of it first", async () => {
  keepsLeft(NOTICE, cameOf(["36", "37"], [], false));
  assert.equal(givenAgain(ask("37")).save, true);
  const { calls } = forms({ 36: [asked()] });
  const goes = sentAgain(calls, failedOf("36"));
  // The page reads the questions again before the answer of the first comes back.
  sharedDrafts.settle((key) => key === "36/1", new Set(["37/1"]), NOTICE);
  assert.equal((await goes).came.how, "kept");
  assert.equal(givenAgain(ask("37")).save, false);
  forget();
});

void test("the person's list stays for a form with no tick, and an answer that is used up does not", () => {
  const begun = () => {
    sharedDrafts.write(NOTICE, seenOf("41", "42"), "One month", FIELD);
    sharedDrafts.tick(ask("42"), false);
  };
  begun();
  keepsLeft(NOTICE, cameOf([], ["41"], false));
  assert.equal(draftOf(NOTICE), undefined);
  begun();
  sharedDrafts.put(NOTICE, new Set(), "One month", "41/1");
  sharedDrafts.write(NOTICE, new Set(), "Six weeks", FIELD);
  sharedDrafts.put(NOTICE, new Set(), "One month", "41/1");
  keepsLeft(NOTICE, cameOf([], ["41"], false));
  assert.deepEqual(draftOf(NOTICE)?.mine, ["One month", "Six weeks"]);
  keepsLeft(NOTICE, cameOf([], ["42"], false));
  assert.equal(draftOf(NOTICE), undefined, "every form has its answer");
});

void test("words wait for a form that was put aside as the others were sent", () => {
  sharedDrafts.write(NOTICE, seenOf("51", "52"), "Six weeks", FIELD);
  keepsLeft(NOTICE, cameOf([], ["51"], false));
  assert.equal(givenAgain(ask("52")).text, "Six weeks");
  forget();
});

const withTicks = (ticks: ReadonlyMap<string, boolean>) => ({
  ticks,
  begunFor: new Map(),
  begun: () => false,
});

void test("words written after a form that asked later got its tick are what Try again sends it", () => {
  const [one, other, later] = [ask("71"), ask("72"), ask("73", { draft: "One month" })];
  const before = handOf(
    stepsOf([], [one, other], withTicks(new Map()), undefined),
    withTicks(new Map()),
    undefined,
  );
  sharedDrafts.tick(later, true);
  const withTick = withTicks(new Map([["73/1", true]]));
  const now = handOf(
    stepsOf([], [one, other, later], withTick, before?.hand),
    withTick,
    before?.hand,
  );
  assert.ok(now?.step.kind === "together" && now.hand.showed);
  sharedDrafts.write(NOTICE, begunWith(now.step, now.hand.showed), "Six weeks", FIELD);
  keepsLeft(NOTICE, cameOf(["73"], ["71", "72"], false));
  assert.equal(givenAgain(later).text, "Six weeks");
  forget();
});
