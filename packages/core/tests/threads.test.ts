// Thread organization (pin, snooze) and cross-application search (T3_FEATURES §2).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { ApplicationNotFound, addApplication, recordJob } from "../src/applications.ts";
import { keepMessage } from "../src/messages.ts";
import { storageLayer } from "../src/storage.ts";
import {
  listThreadStates,
  renameApplication,
  searchApplications,
  setPinned,
  setSnoozed,
} from "../src/threads.ts";
import { inFolder, plain, run } from "./folder.ts";
import { wordsInTurkish } from "./turkish.ts";

const seedSearchApps = (folder: string, secretFile: string) =>
  Effect.gen(function* () {
    const a = yield* addApplication({
      company: null,
      roleTitle: null,
      location: "Berlin",
      sourceUrl: "https://orchard-lane.example/jobs/1",
      status: "in_progress",
    });
    const dirA = yield* recordJob(folder, a, {
      company: "Orchard Lane",
      role: "Systems Designer",
      description: "Build resilient design tokens and accessible Arabic forms.",
      language: "en",
    });
    writeFileSync(
      join(folder, dirA, "answers.json"),
      JSON.stringify([{ question: "Notice period", answer: "Four weeks" }]),
    );
    yield* keepMessage(a, "Mention my Berlin relocation timeline");

    const b = yield* addApplication({
      company: "المسار الهادئ",
      roleTitle: "مهندسة برمجيات",
      location: "القاهرة",
      sourceUrl: "https://quiet-path.example/jobs/2",
      status: "inbox",
    });
    const dirB = yield* recordJob(folder, b, {
      company: "أحمد للبرمجيات",
      role: "مهندسة برمجيات",
      description: "تطوير واجهات مستخدم عربية.",
      language: "ar",
    });
    symlinkSync(secretFile, join(folder, dirB, "answers.json"));
    return { a, b };
  });

void test("pin and snooze persist per application and reject unknown application ids", () =>
  inFolder(async (folder) => {
    const states = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const id = yield* addApplication({
          company: "Orchard Lane",
          roleTitle: "Staff Engineer",
          location: "Remote",
          sourceUrl: "https://orchard-lane.example/jobs/1",
          status: "in_progress",
        });
        yield* setPinned(id, true);
        yield* setSnoozed(id, "2026-12-10T09:00:00Z");
        const mid = yield* listThreadStates;
        assert.equal(mid.length, 1);
        assert.equal(mid[0]?.pinned, true);
        assert.equal(mid[0]?.snoozedUntil, "2026-12-10T09:00:00Z");
        yield* setPinned(id, false);
        yield* setSnoozed(id, null);
        return yield* listThreadStates;
      }),
    );
    assert.equal(states.length, 1);
    assert.equal(states[0]?.pinned, false);
    assert.equal(states[0]?.snoozedUntil, null);
    for (const change of [setPinned(9999, true), setSnoozed(9999, null)]) {
      const missing = await run(storageLayer(folder), Effect.flip(change));
      assert.ok(missing instanceof ApplicationNotFound);
      assert.equal(missing.id, 9999);
    }
  }));

void test("application search ignores Latin accents but keeps kana distinct", () =>
  inFolder(async (folder) => {
    const db = storageLayer(folder);
    const id = await run(
      db,
      addApplication({
        company: "バス",
        roleTitle: "Développeur",
        location: null,
        sourceUrl: "https://orchard.example/jobs/1",
        status: "inbox",
      }),
    );
    assert.deepEqual(await run(db, searchApplications(folder, "developpeur")), [id]);
    assert.deepEqual(await run(db, searchApplications(folder, "ハス")), []);
  }));

void test("searchApplications folds Arabic forms, ignores answers.json keys, and ignores symlinks", () =>
  inFolder(async (folder) => {
    const outside = mkdtempSync(join(tmpdir(), "applycalm-outside-"));
    try {
      const secretFile = join(outside, "secret.txt");
      writeFileSync(secretFile, "EXTERNAL_SECRET_TOKEN");
      const result = await run(
        storageLayer(folder),
        Effect.gen(function* () {
          const { a, b } = yield* seedSearchApps(folder, secretFile);
          return {
            a,
            b,
            byJobMd: yield* searchApplications(folder, "tokens arabic"),
            byAnswer: yield* searchApplications(folder, "four weeks"),
            byJsonKey: yield* searchApplications(folder, "question"),
            byMessage: yield* searchApplications(folder, "relocation"),
            byArabicFolded: yield* searchApplications(folder, "احمد مهندسه"),
            bySymlink: yield* searchApplications(folder, "EXTERNAL_SECRET_TOKEN"),
            all: yield* searchApplications(folder, "   "),
          };
        }),
      );
      assert.deepEqual(result.byJobMd, [result.a]);
      assert.deepEqual(result.byAnswer, [result.a]);
      assert.deepEqual(result.byJsonKey, []);
      assert.deepEqual(result.byMessage, [result.a]);
      assert.deepEqual(result.byArabicFolded, [result.b]);
      assert.deepEqual(result.bySymlink, []);
      assert.deepEqual(
        result.all.toSorted((x, y) => x - y),
        [result.a, result.b].toSorted((x, y) => x - y),
      );
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  }));

void test("a renamed application goes by its own name, and the job keeps its employer and role", () =>
  inFolder(async (folder) => {
    const layer = storageLayer(folder);
    const job = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(yield* sql`SELECT company, role_title, updated_at FROM applications`);
    });
    const names = Effect.map(listThreadStates, (states) => states.map(({ name }) => name));
    const steps = Effect.gen(function* () {
      const id = yield* addApplication({
        company: "Orchard Lane",
        roleTitle: "Garden Planner",
        location: null,
        sourceUrl: "https://orchard-lane.example/jobs/3",
        status: "in_progress",
      });
      const saved = yield* job;
      yield* renameApplication(id, "The one near home");
      assert.deepEqual(yield* names, ["The one near home"]);
      assert.deepEqual(yield* job, saved);
      assert.deepEqual(yield* searchApplications(folder, "near home"), [id]);
      assert.deepEqual(yield* searchApplications(folder, "garden planner"), [id]);
      // An empty name and the job's own both give the row back to the job.
      yield* renameApplication(id, "");
      assert.deepEqual(yield* names, [null]);
      yield* renameApplication(id, "Call them");
      yield* renameApplication(id, "Garden Planner");
      assert.deepEqual(yield* names, [null]);
    });
    await run(layer, steps);
    await assert.rejects(() => run(layer, renameApplication(9999, "Nobody")));
  }));

void test("a computer set to Turkish searches the same words as any other", () => {
  assert.equal(wordsInTurkish().searched, "api مهندس");
});
