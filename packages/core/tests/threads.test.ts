// Thread organization (pin, snooze, settle, archive) and cross-application search (T3_FEATURES §2).
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { addApplication, recordJob } from "../src/applications.ts";
import { keepMessage } from "../src/messages.ts";
import { storageLayer } from "../src/storage.ts";
import {
  listThreadStates,
  searchApplications,
  setPinned,
  setSettled,
  setSnoozed,
} from "../src/threads.ts";
import { inFolder, run } from "./folder.ts";

void test("pin, snooze, and settle persist per application and reject unknown application ids", () =>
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
        yield* setSettled(id, true);
        const mid = yield* listThreadStates;
        assert.equal(mid.length, 1);
        assert.equal(mid[0]?.pinned, true);
        assert.equal(mid[0]?.snoozedUntil, "2026-12-10T09:00:00Z");
        assert.notEqual(mid[0]?.settledAt, null);

        yield* setPinned(id, false);
        yield* setSnoozed(id, null);
        yield* setSettled(id, false);
        return yield* listThreadStates;
      }),
    );
    assert.equal(states.length, 1);
    assert.equal(states[0]?.pinned, false);
    assert.equal(states[0]?.snoozedUntil, null);
    assert.equal(states[0]?.settledAt, null);

    await assert.rejects(() => run(storageLayer(folder), setPinned(9999, true)));
  }));

void test("searchApplications matches company, role, job.md, answers.json, and messages in en and ar", () =>
  inFolder(async (folder) => {
    const result = await run(
      storageLayer(folder),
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
          fit: { strengths: ["Design systems"], gaps: [] },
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

        const byJobMd = yield* searchApplications(folder, "tokens arabic");
        const byAnswer = yield* searchApplications(folder, "four weeks");
        const byMessage = yield* searchApplications(folder, "relocation");
        const byArabic = yield* searchApplications(folder, "برمجيات المسار");
        const all = yield* searchApplications(folder, "   ");
        const none = yield* searchApplications(folder, "nonexistent-keyword");
        return { a, b, byJobMd, byAnswer, byMessage, byArabic, all, none };
      }),
    );
    assert.deepEqual(result.byJobMd, [result.a]);
    assert.deepEqual(result.byAnswer, [result.a]);
    assert.deepEqual(result.byMessage, [result.a]);
    assert.deepEqual(result.byArabic, [result.b]);
    assert.deepEqual(
      result.all.toSorted((x, y) => x - y),
      [result.a, result.b].toSorted((x, y) => x - y),
    );
    assert.deepEqual(result.none, []);
  }));
