import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication } from "../src/applications.ts";
import { noteHeld } from "../src/held-forms.ts";
import { pauseQuestions } from "../src/questions.ts";
import { addRunEvent, runsOf, startRun } from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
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
const ASKED = {
  kind: "question",
  number: 1,
  question: "Why Kestrel Maps?",
  draft: "Its maps of hiking trails.",
  saveable: true,
  at: AT,
};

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

void test("a run whose saved event of a kind this build knows doesn't parse still fails to read", () =>
  inFolder(async (folder) => {
    const { application } = await savedBy(folder, [{ ...READ, step: 5 }]);
    await assert.rejects(inStore(folder, runsOf(application)));
  }));
