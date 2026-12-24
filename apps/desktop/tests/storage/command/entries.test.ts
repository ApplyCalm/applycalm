// What the command line tool reads of a real workspace: its list, one application and how far each
// has come. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, ApplicationNotFound } from "@applycalm/core/applications";
import { handOff } from "@applycalm/core/fill";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { moveApplication } from "@applycalm/core/tracking";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { listEntries, showEntry } from "../../../src/main/command/entries.ts";
import { stageOf, startedFrom } from "../../../src/main/command/stage.ts";
import { testFolder } from "../folder.ts";

const folder = testFolder("command-entries");
const LINK = "https://jobs.orchard-lane.example/12";

const adding = (roleTitle: string | null) =>
  addApplication({
    company: roleTitle === null ? null : "Orchard Lane",
    roleTitle,
    location: null,
    sourceUrl: LINK,
    status: "in_progress",
  });

/** Runs `work` on a new workspace of its own. */
function at<A, E>(name: string, work: Effect.Effect<A, E, SqlClient.SqlClient>): Promise<A> {
  const home = join(folder, name);
  mkdirSync(home);
  return Effect.runPromise(work.pipe(Effect.provide(storageLayer(home))));
}

const stage = (id: number) => Effect.map(stageOf(id), (now) => now.stage);

void test("an application is followed from its start to a ready form", () =>
  at(
    "ready",
    Effect.gen(function* () {
      const id = yield* adding("Baker");
      assert.equal(yield* stage(id), "goingOn");
      const reading = yield* startRun(id, "codex");
      assert.equal(yield* stage(id), "goingOn");
      yield* endRun(reading, "ended");
      // The next turn has not begun, and nothing waits on the person.
      assert.equal(yield* stage(id), "goingOn");
      const fill = yield* startRun(id, "codex");
      yield* askQuestion(fill, { question: "When can you start?" });
      const asks = yield* stageOf(id);
      assert.equal(asks.stage, "needsYou");
      assert.equal(asks.needs?.kind, "question");
      const other = yield* adding("Cook");
      yield* handOff(yield* startRun(other, "codex"), { reason: "ready_to_submit", message: "" });
      assert.equal(yield* stage(other), "ready");
      yield* moveApplication(other, "applied");
      assert.equal(yield* stage(other), "ready");
    }),
  ));

void test("an application ends as failed or stopped", () =>
  at(
    "ends",
    Effect.gen(function* () {
      const ending = (state: "ended" | "failed", reason: "stopped" | "byPerson" | "tookControl") =>
        Effect.gen(function* () {
          const id = yield* adding("Baker");
          yield* endRun(yield* startRun(id, "codex"), state, { kind: "ended", reason });
          return yield* stage(id);
        });
      assert.equal(yield* ending("failed", "stopped"), "failed");
      assert.equal(yield* ending("ended", "byPerson"), "stopped");
      assert.equal(yield* ending("ended", "tookControl"), "stopped");
      const archived = yield* adding("Baker");
      yield* moveApplication(archived, "archived");
      assert.equal(yield* stage(archived), "stopped");
      assert.equal(yield* stage(999), "stopped", "one the person deleted");
    }),
  ));

void test("the application a link started is the first with that link since then", () =>
  at(
    "started",
    Effect.gen(function* () {
      yield* adding("Older");
      const since = "2999-01-01T00:00:00.000Z";
      assert.equal(yield* startedFrom(LINK, since), undefined);
      assert.equal(yield* startedFrom(LINK, "2000-01-01T00:00:00.000Z"), 1);
      assert.equal(yield* startedFrom(`${LINK}/other`, "2000-01-01T00:00:00.000Z"), undefined);
    }),
  ));

void test("the list keeps its shape for a program", () =>
  at(
    "list",
    Effect.gen(function* () {
      const id = yield* adding("Baker");
      yield* askQuestion(yield* startRun(id, "codex"), { question: "When can you start?" });
      const [entry, ...more] = yield* listEntries;
      assert.deepEqual(more, []);
      assert.ok(entry);
      assert.match(entry.changedAt, /^\d{4}-\d\d-\d\dT/);
      assert.deepEqual(
        { ...entry, changedAt: "" },
        {
          number: 1,
          company: "Orchard Lane",
          role: "Baker",
          status: "needsYou",
          needs: { kind: "question" },
          link: LINK,
          changedAt: "",
        },
      );
    }),
  ));

void test("one application is shown with its last steps, and with none of the person's answers", () =>
  at(
    "show",
    Effect.gen(function* () {
      const id = yield* adding(null);
      const run = yield* startRun(id, "codex");
      const number = yield* askQuestion(run, { question: "What is your salary now?" });
      yield* answerQuestion(id, { number, text: "SECRET-41000", save: false });
      const shown = yield* showEntry(id);
      assert.deepEqual(
        shown.steps.map(({ what, about }) => ({ what, about })),
        [{ what: "answered", about: "What is your salary now?" }],
      );
      assert.equal(shown.stage, "goingOn");
      assert.deepEqual(Object.keys(shown), [
        "number",
        "company",
        "role",
        "status",
        "needs",
        "link",
        "changedAt",
        "location",
        "savedAt",
        "appliedAt",
        "stage",
        "steps",
      ]);
      assert.doesNotMatch(JSON.stringify(shown), /SECRET/);
      assert.equal(shown.needs, null);
      const missing = yield* Effect.flip(showEntry(9));
      assert.ok(missing instanceof ApplicationNotFound);
    }),
  ));
