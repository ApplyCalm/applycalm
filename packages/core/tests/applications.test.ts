import assert from "node:assert/strict";
import { test } from "node:test";
import { inspect } from "node:util";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { addApplication, listApplications, type NewApplication } from "../src/applications.ts";
import { storageLayer } from "../src/storage.ts";
import { inFolder, run } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const KESTREL: NewApplication = {
  company: "Kestrel Maps",
  roleTitle: "Frontend Engineer, Maps",
  sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
  location: "Remote",
  status: "in_progress",
};

// 2026-12-02 at 09:30 UTC, then an hour later, so each saved time is known.
const NOW = Date.UTC(2026, 11, 2, 9, 30);
const HOUR = 3_600_000;
const atTime = <A, E, R>(at: number, effect: Effect.Effect<A, E, R>) =>
  TestClock.setTime(at).pipe(Effect.andThen(effect));
const withClock = (folder: string) => Layer.merge(storageLayer(folder), TestClock.layer());

void test("an application keeps the job as given, and last changed when it was made", () =>
  inFolder(async (folder) => {
    const id = await run(withClock(folder), atTime(NOW, addApplication(KESTREL)));
    const at = new Date(NOW).toISOString();
    assert.deepEqual(await run(storageLayer(folder), listApplications), [
      {
        id,
        ...KESTREL,
        route: null,
        postingState: "unchecked",
        postingClosedAt: null,
        createdAt: at,
        updatedAt: at,
      },
    ]);
  }));

void test("a job not read yet keeps no company, role or place", () =>
  inFolder(async (folder) => {
    const unread = { ...KESTREL, company: null, roleTitle: null, location: null };
    await run(storageLayer(folder), addApplication(unread));
    const [saved] = await run(storageLayer(folder), listApplications);
    assert.deepEqual([saved?.company, saved?.roleTitle, saved?.location], [null, null, null]);
  }));

void test("the list shows the application changed last first", () =>
  inFolder(async (folder) => {
    const saffron = { ...KESTREL, company: "Saffron Pay", roleTitle: "Product Engineer" };
    await run(withClock(folder), atTime(NOW, addApplication(KESTREL)));
    await run(withClock(folder), atTime(NOW + HOUR, addApplication(saffron)));
    const rows = await run(storageLayer(folder), listApplications);
    assert.deepEqual(
      rows.map((row) => row.company),
      ["Saffron Pay", "Kestrel Maps"],
    );
  }));

const insert = (status: string, route: string | null, postingState: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = new Date(NOW).toISOString();
    yield* sql`INSERT INTO applications ${sql.insert({
      status,
      route,
      posting_state: postingState,
      created_at: at,
      updated_at: at,
    })}`;
  });

void test("the table refuses a status, a route or a posting state outside §6.2's lists", () =>
  inFolder(async (folder) => {
    const fails = (effect: Effect.Effect<void, unknown, SqlClient.SqlClient>) =>
      assert.rejects(run(storageLayer(folder), effect), (error) =>
        /CHECK constraint failed/.test(inspect(error, { depth: 4 })),
      );
    await fails(insert("sent", null, "unchecked"));
    await fails(insert("inbox", "linkedin", "unchecked"));
    await fails(insert("inbox", null, "gone"));
    await run(storageLayer(folder), insert("inbox", "employer_site", "open"));
  }));
