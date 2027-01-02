// What the command line tool reads of a real workspace: its list, one application and how far each
// has come. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, ApplicationNotFound } from "@applycalm/core/applications";
import { askApproval } from "@applycalm/core/approvals";
import { noteDownload } from "@applycalm/core/downloads";
import { handOff } from "@applycalm/core/fill";
import { waitForReset } from "@applycalm/core/limit-waits";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import type { RunEndReason } from "@applycalm/core/run-events";
import { endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { moveApplication } from "@applycalm/core/tracking";
import { joinLine } from "@applycalm/core/waiting-line";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { listEntries, showEntry } from "../../../src/main/command/entries.ts";
import { listLines } from "../../../src/main/command/lines.ts";
import { stageOf, startedFrom } from "../../../src/main/command/stage.ts";
import { startMainI18n } from "../../../src/main/main-i18n.ts";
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

/** The stage of an application whose one turn ended as `state`, with `why`. */
const ending = (
  state: "ended" | "failed",
  why: { reason: RunEndReason; cutOff?: "agent" | "person" },
  file?: string,
) =>
  Effect.gen(function* () {
    const id = yield* adding("Baker");
    yield* endRun(yield* startRun(id, "codex"), state, { kind: "ended", ...why });
    if (file !== undefined) yield* noteDownload(id, { file, kept: true });
    return yield* stage(id);
  });

void test("an application is followed from its start to a ready form", () =>
  at(
    "ready",
    Effect.gen(function* () {
      const id = yield* adding("Baker");
      // Its first turn has not begun, and nothing says that it will.
      assert.equal(yield* stage(id), "idle");
      yield* joinLine(id, {});
      assert.equal(yield* stage(id), "waits");
      const reading = yield* startRun(id, "codex");
      assert.equal(yield* stage(id), "goingOn");
      yield* endRun(reading, "ended");
      // The next turn has not begun, and nothing waits on the person.
      assert.equal(yield* stage(id), "idle");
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
      assert.equal(yield* ending("failed", { reason: "stopped" }), "failed");
      assert.equal(yield* ending("ended", { reason: "byPerson" }), "stopped");
      const late = yield* ending("ended", { reason: "byPerson" }, "terms.pdf");
      assert.equal(late, "stopped", "a file its page gave came after the Stop");
      assert.equal(yield* ending("ended", { reason: "tookControl" }), "stopped");
      const archived = yield* adding("Baker");
      yield* moveApplication(archived, "archived");
      assert.equal(yield* stage(archived), "stopped");
      const closed = yield* adding("Baker");
      yield* keepPostingAnswer(closed, "closed");
      assert.equal(yield* stage(closed), "stopped", "its posting closed before its first turn");
    }),
  ));

void test("a turn the app closed on goes on by itself, or waits for the person's Continue", () =>
  at(
    "cut-off",
    Effect.gen(function* () {
      const cut = { reason: "stopped", cutOff: "agent" } as const;
      assert.equal(yield* ending("failed", cut), "cutOff");
      assert.equal(yield* ending("failed", { ...cut, cutOff: "person" }), "needsYou");
      // The app takes them up one after another, so this one waits for the one at work.
      yield* startRun(yield* adding("Cook"), "codex");
      assert.equal(yield* ending("failed", cut), "waits");
    }),
  ));

void test("an application that goes on by itself at its limit's reset waits, and did not stop", () =>
  at(
    "reset",
    Effect.gen(function* () {
      const id = yield* adding("Baker");
      const run = yield* startRun(id, "codex");
      const resetsAt = "2999-01-01T00:00:00.000Z";
      yield* endRun(run, "failed", { kind: "ended", reason: "usageLimit", resetsAt });
      assert.equal(yield* stage(id), "failed");
      assert.equal(yield* waitForReset(id, run), true);
      assert.equal(yield* stage(id), "waits");
    }),
  ));

void test("a retry that joins the waiting line waits, and did not fail", () =>
  at(
    "retry",
    Effect.gen(function* () {
      const id = yield* adding("Baker");
      yield* endRun(yield* startRun(id, "codex"), "failed", { kind: "ended", reason: "stopped" });
      assert.equal(yield* stage(id), "failed");
      yield* joinLine(id, {});
      assert.equal(yield* stage(id), "waits");
      const [entry] = yield* listEntries;
      assert.equal(entry?.needs, null);
    }),
  ));

void test("a status the person set after the agent stopped is what the wait ends with", () =>
  at(
    "chosen",
    Effect.gen(function* () {
      const id = yield* adding("Baker");
      yield* endRun(yield* startRun(id, "codex"), "failed", { kind: "ended", reason: "stopped" });
      yield* moveApplication(id, "ready");
      assert.equal(yield* stage(id), "ready");
      yield* moveApplication(id, "needs_you");
      assert.equal(yield* stage(id), "needsYou");
      yield* moveApplication(id, "in_progress");
      assert.equal(yield* stage(id), "stopped");
      const other = yield* adding("Cook");
      const run = yield* startRun(other, "codex");
      yield* handOff(run, { reason: "ready_to_submit", message: "" });
      yield* endRun(run, "ended");
      yield* moveApplication(other, "in_progress");
      assert.equal(yield* stage(other), "stopped");
    }),
  ));

void test("the application a link started is the first with that link since then", () =>
  at(
    "started",
    Effect.gen(function* () {
      yield* adding("Older");
      yield* adding("Newer");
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

void test("a job the agent suggests is no permission it asks for", () =>
  at(
    "suggestion",
    Effect.gen(function* () {
      const id = yield* adding("Baker");
      const job = { company: "Tern Bakery", role: "Baker" };
      yield* askApproval(yield* startRun(id, "codex"), { asks: "application", job });
      const { needs, steps } = yield* showEntry(id);
      assert.deepEqual([needs, steps], [{ kind: "approval", suggestion: true }, []]);
      const { t } = yield* Effect.promise(() => startMainI18n("en"));
      const [entry] = yield* listEntries;
      assert.ok(entry);
      const lines = listLines({ t, language: "en", digits: "latn" }, [entry]).join("\n");
      assert.ok(lines.includes(t("notice.suggestion")), lines);
    }),
  ));

void test("one application the person marked as applied says so among its last steps", () =>
  at(
    "marked",
    Effect.gen(function* () {
      const id = yield* adding("Baker");
      const names = Effect.map(showEntry(id), ({ steps }) => steps.map(({ what }) => what));
      yield* moveApplication(id, "applied");
      assert.deepEqual(yield* names, ["markedApplied"]);
      yield* moveApplication(id, "ready");
      assert.deepEqual(yield* names, []);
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
