import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication } from "../src/applications.ts";
import { noteHeld } from "../src/held-forms.ts";
import {
  answerQuestion,
  askQuestion,
  lastRunAsked,
  pauseQuestions,
  waitingQuestions,
} from "../src/questions.ts";
import { isKnownEvent } from "../src/run-events.ts";
import { addRunEvent, changeStatus, runsOf, startRun } from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import { status } from "./filling.ts";
import { inFolder, run } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const KESTREL = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
  status: "in_progress",
} as const;
const AT = "2026-12-20T09:30:00.000Z";
// An end a newer build saved, for a reason this build has no words for, with a field of its own.
const LATER = {
  kind: "ended",
  reason: "laterReason",
  said: "Codex stopped.",
  at: AT,
  retryAfter: { minutes: 5 },
};
// An event of a kind this build has no schema for, as a newer build may save one, with fields of
// its own.
const LATER_KIND = { kind: "laterKind", at: AT, note: "A newer build's own note.", items: [1, 2] };
const READ = { kind: "step", step: "readJob", at: AT };
// Events of kinds this build knows, as a newer build may save them: with a field of its own, and
// with a value this build has no words for.
const READ_LATER_FIELD = { ...READ, took: { seconds: 3 } };
const LATER_STEP = { ...READ, step: "laterStep" };
const ASKED = {
  kind: "question",
  number: 1,
  question: "Why Kestrel Maps?",
  draft: "Its maps of hiking trails.",
  saveable: true,
  at: AT,
};

// A handoff a newer build saved, for a reason this build has no words for.
const LATER_HANDOFF = {
  kind: "handoff",
  reason: "laterReason",
  message: "Type the code the site sent you.",
  at: AT,
};
// A question a newer build saved with a value this build can't read, which the person answered.
const LATER_QUESTION = { ...ASKED, yesNo: "laterSort" };
const ANSWERED = { kind: "answer", number: 1, text: "Its trails.", saved: false, at: AT };

const inStore = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  run(storageLayer(folder), effect);

/** An application with one run whose saved events are `events`, as another build left them. */
const savedBy = async (folder: string, events: readonly object[]) => {
  const application = await inStore(folder, addApplication(KESTREL));
  const id = await inStore(folder, startRun(application, "codex"));
  const keep = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE agent_runs SET events_json = ${JSON.stringify(events)} WHERE id = ${id}`;
  });
  await inStore(folder, keep);
  return { application, id };
};

const savedEvents = (folder: string, id: number) =>
  inStore(
    folder,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const rows = yield* sql<{ events: string }>`
        SELECT events_json AS events FROM agent_runs WHERE id = ${id}
      `;
      const [row] = rows;
      assert.ok(row);
      const events: unknown = JSON.parse(row.events);
      return events;
    }),
  );

void test("an application's runs still read when one ended for a reason this build doesn't know", () =>
  inFolder(async (folder) => {
    const { application } = await savedBy(folder, [LATER]);
    const runs = await inStore(folder, runsOf(application));
    assert.deepEqual(
      runs.map((each) => each.events),
      [[LATER]],
    );
  }));

void test("a run keeps an end reason this build doesn't know as it was saved, when it takes more", () =>
  inFolder(async (folder) => {
    const { id } = await savedBy(folder, [LATER]);
    await inStore(folder, addRunEvent(id, { kind: "step", step: "readJob" }));
    const events = await savedEvents(folder, id);
    assert.ok(Array.isArray(events));
    assert.deepEqual(events[0], LATER);
    assert.equal(events.length, 2);
  }));

void test("an application's runs still read when one holds an event of a kind this build doesn't know", () =>
  inFolder(async (folder) => {
    const { application } = await savedBy(folder, [LATER_KIND, READ]);
    const runs = await inStore(folder, runsOf(application));
    assert.deepEqual(
      runs.map((each) => each.events),
      [[READ]],
    );
  }));

void test("a run keeps an event of a kind this build doesn't know as it was saved, when it takes more", () =>
  inFolder(async (folder) => {
    const { id } = await savedBy(folder, [LATER_KIND]);
    await inStore(folder, addRunEvent(id, { kind: "step", step: "readJob" }));
    const events = await savedEvents(folder, id);
    assert.ok(Array.isArray(events));
    assert.deepEqual(events[0], LATER_KIND);
    assert.equal(events.length, 2);
  }));

void test("a run keeps an event of a kind this build doesn't know as it was saved, when its questions change", () =>
  inFolder(async (folder) => {
    const { application, id } = await savedBy(folder, [LATER_KIND, ASKED]);
    await inStore(folder, pauseQuestions(application, id));
    assert.deepEqual(await savedEvents(folder, id), [
      LATER_KIND,
      { ...ASKED, needsHandBack: true },
    ]);
  }));

void test("a run keeps an event of a kind this build doesn't know as it was saved, when a held form's note goes", () =>
  inFolder(async (folder) => {
    const site = "careers.kestrel-maps.example";
    const held = { kind: "held", form: "4f0c", site, at: AT };
    const { application, id } = await savedBy(folder, [LATER_KIND, held]);
    await inStore(folder, noteHeld(application, { form: "9a1b", site }, "4f0c"));
    const events = await savedEvents(folder, id);
    assert.ok(Array.isArray(events));
    assert.deepEqual(events[0], LATER_KIND);
    assert.equal(events.length, 2);
    assert.match(JSON.stringify(events[1]), /"form":"9a1b"/);
  }));

void test("a run keeps a newer build's field on an event this build knows, when it takes more", () =>
  inFolder(async (folder) => {
    const { id } = await savedBy(folder, [READ_LATER_FIELD]);
    await inStore(folder, addRunEvent(id, { kind: "step", step: "readJob" }));
    const events = await savedEvents(folder, id);
    assert.ok(Array.isArray(events));
    assert.deepEqual(events[0], READ_LATER_FIELD);
    assert.equal(events.length, 2);
  }));

void test("a run keeps a newer build's field on an event this build changes, when its questions change", () =>
  inFolder(async (folder) => {
    const asked = { ...ASKED, draftedBy: "laterAgent" };
    const { application, id } = await savedBy(folder, [asked]);
    await inStore(folder, pauseQuestions(application, id));
    assert.deepEqual(await savedEvents(folder, id), [{ ...asked, needsHandBack: true }]);
  }));

void test("an application's runs still read when an event of a kind this build knows has a value it doesn't, and count it", () =>
  inFolder(async (folder) => {
    const { application } = await savedBy(folder, [LATER_STEP, READ]);
    const runs = await inStore(folder, runsOf(application));
    assert.deepEqual(
      runs.map(({ events, hidden }) => ({ events, hidden })),
      [{ events: [READ], hidden: 1 }],
    );
  }));

void test("a run counts each event it can't show, and only those", () =>
  inFolder(async (folder) => {
    const { application } = await savedBy(folder, [LATER_KIND, READ_LATER_FIELD, LATER_STEP]);
    const [counted] = await inStore(folder, runsOf(application));
    assert.equal(counted?.hidden, 2);
    const { application: shown } = await savedBy(folder, [READ, LATER]);
    const [all] = await inStore(folder, runsOf(shown));
    assert.equal(all?.hidden, undefined);
  }));

void test("a run keeps an event of a kind this build knows with a value it doesn't as saved, when it takes more", () =>
  inFolder(async (folder) => {
    const { id } = await savedBy(folder, [LATER_STEP]);
    await inStore(folder, addRunEvent(id, { kind: "step", step: "readJob" }));
    const events = await savedEvents(folder, id);
    assert.ok(Array.isArray(events));
    assert.deepEqual(events[0], LATER_STEP);
    assert.equal(events.length, 2);
  }));

// An entry with no kind is no event of any build, so the run can't be read as saved.
void test("a run whose saved entry has no kind still fails to read", () =>
  inFolder(async (folder) => {
    const { application } = await savedBy(folder, [{ at: AT, step: "readJob" }]);
    await assert.rejects(inStore(folder, runsOf(application)));
  }));

// The handoff may be one of the events this build can't show, so the agent waits on Hand back.
void test("an answer to the last question doesn't start the agent while its run holds an event this build can't show", () =>
  inFolder(async (folder) => {
    const { application } = await savedBy(folder, [ASKED, LATER_HANDOFF]);
    await inStore(folder, changeStatus(application, "needs_you"));
    assert.equal(await inStore(folder, lastRunAsked(application)), false);
    const reply = { number: 1, text: "Its trails.", save: false };
    await inStore(folder, answerQuestion(application, reply));
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
  }));

void test("a question takes a number of its own after one this build can't show", () =>
  inFolder(async (folder) => {
    const { application, id } = await savedBy(folder, [LATER_QUESTION, ANSWERED]);
    const number = await inStore(folder, askQuestion(id, { question: "When could you start?" }));
    assert.equal(number, 2);
    const waiting = await inStore(folder, waitingQuestions(application));
    assert.deepEqual(
      waiting.map((question) => question.number),
      [2],
    );
  }));

void test("a run keeps a call the agent made by name and end alone, and a word of neither is refused", () =>
  inFolder(async (folder) => {
    const { application, id } = await savedBy(folder, []);
    await inStore(folder, addRunEvent(id, { kind: "call", did: "type", came: "personsField" }));
    const [kept] = await inStore(folder, runsOf(application));
    assert.deepEqual(kept?.events, [
      { kind: "call", did: "type", came: "personsField", at: kept?.events[0]?.at },
    ]);
    assert.ok(!isKnownEvent({ kind: "call", did: "ac_browser_act", came: "done", at: AT }));
    assert.ok(!isKnownEvent({ kind: "call", did: "type", came: "Typed 1990-01-02", at: AT }));
  }));
