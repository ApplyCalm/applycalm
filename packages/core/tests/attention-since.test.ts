// When something began to wait on the person, which a phone says beside it. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { askApproval } from "../src/approvals.ts";
import { sinceOf } from "../src/attention-since.ts";
import { noteDownload } from "../src/downloads.ts";
import { handBack, handOff } from "../src/fill.ts";
import { chooseCv, proposeCv, skipFit } from "../src/fit.ts";
import { noteHeld } from "../src/held-forms.ts";
import { declineHelper } from "../src/helper-asks.ts";
import { startHelperRun } from "../src/helpers.ts";
import { waitsOrNext } from "../src/next-step.ts";
import { preparePack } from "../src/pack.ts";
import { answerQuestion, askQuestion } from "../src/questions.ts";
import { askSite, endRun, proposeRoute, startRun } from "../src/runs.ts";
import { keepTailoring } from "../src/tailor.ts";
import { moveApplication } from "../src/tracking.ts";
import { readyFork, tailored } from "./family.ts";
import { approved, atTime, BOARD, HOST, inStore, iso, MINUTE, NOW, ON_SITE } from "./filling.ts";
import { FIT, REASONS, recorded } from "./fit-job.ts";
import { inFolder } from "./folder.ts";
import { answerCard } from "./site-card.ts";

/** What `application` waits on, by its kind, and when that began. */
async function waited(folder: string, application: number) {
  const waits = await inStore(folder, waitsOrNext(application));
  if (waits === undefined) return undefined;
  return [waits.kind, await inStore(folder, sinceOf(application, waits))];
}

/** Runs each step a minute after the one before it, the first a minute after NOW. */
function byMinutes(folder: string) {
  let minutes = 0;
  return <A, E>(step: Effect.Effect<A, E, SqlClient.SqlClient>) => {
    minutes += 1;
    return atTime(folder, NOW + minutes * MINUTE, step);
  };
}
const minute = (count: number) => iso(NOW + count * MINUTE);

void test("a card waits since the agent put it there, whatever its run did after", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder, false);
    const next = byMinutes(folder);
    await next(proposeRoute(runId, ON_SITE));
    await next(askSite(runId, HOST));
    assert.deepEqual(await waited(folder, application), ["site", minute(2)]);
    await next(answerCard(application, { domain: HOST, confirmed: true }));
    await next(proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    assert.deepEqual(await waited(folder, application), ["fit", minute(4)]);
    await next(chooseCv(application, maps, "en"));
    const patches = [{ kind: "replace_summary" as const, text: "Draws maps.", cites: [1] }];
    await next(keepTailoring(runId, patches));
    await next(endRun(runId, "failed", { kind: "ended", reason: "stopped" }));
    assert.deepEqual(await waited(folder, application), ["cvChanges", minute(6)]);
  }));

void test("questions wait since the first one that still has no answer", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const next = byMinutes(folder);
    const fill = await next(startRun(application, "codex"));
    const first = await next(askQuestion(fill, { question: "When can you start?" }));
    await next(askQuestion(fill, { question: "Which city?" }));
    assert.deepEqual(await waited(folder, application), ["question", minute(2)]);
    await next(answerQuestion(application, { number: first, text: "In May", save: false }));
    assert.deepEqual(await waited(folder, application), ["question", minute(3)]);
  }));

void test("a request of the agent's own setup and a helper wait since each asked", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const next = byMinutes(folder);
    const run = await next(startRun(application, "codex"));
    const asks = { harness: "claude", task: "Check the gaps.", asks: "claude" };
    const first = await next(startHelperRun(run, asks));
    await next(startHelperRun(run, asks));
    assert.deepEqual(await waited(folder, application), ["helper", minute(2)]);
    await next(declineHelper(application, first.id));
    assert.deepEqual(await waited(folder, application), ["helper", minute(3)]);
    await next(askApproval(run, { asks: "command" }));
    await next(askApproval(run, { asks: "command" }));
    assert.deepEqual(await waited(folder, application), ["approval", minute(5)]);
  }));

void test("a form waits since it was handed over or held, and one that is ready since then too", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const next = byMinutes(folder);
    const login = await next(startRun(application, "codex"));
    await next(handOff(login, { reason: "login_required", message: "Sign in." }));
    await next(endRun(login, "ended"));
    assert.deepEqual(await waited(folder, application), ["form", minute(2)]);
    await next(handBack(application));
    const last = await next(startRun(application, "codex"));
    await next(handOff(last, { reason: "ready_to_submit", message: "Read it." }));
    assert.deepEqual(await waited(folder, application), ["ready", minute(6)]);
    await next(noteHeld(application, { form: "f1", site: HOST }));
    assert.deepEqual(await waited(folder, application), ["form", minute(7)]);
  }));

void test("a pack waits since it was made, and a failure since the run ended", () =>
  inFolder(async (folder) => {
    const application = await approved(folder, BOARD);
    const next = byMinutes(folder);
    const run = await next(startRun(application, "codex"));
    await next(preparePack(folder, run, { answers: [], note: "Apply on the board." }));
    await next(endRun(run, "ended"));
    assert.deepEqual(await waited(folder, application), ["ready", minute(2)]);
    const again = await next(startRun(application, "codex"));
    await next(endRun(again, "failed", { kind: "ended", reason: "stopped" }));
    assert.deepEqual(await waited(folder, application), ["failed", minute(5)]);
    // A file its page still gave ends no run.
    await next(noteDownload(application, { file: "terms.pdf", kept: true }));
    assert.deepEqual(await waited(folder, application), ["failed", minute(5)]);
  }));

void test("what no event tells the start of has none", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    // A step nothing started, which counts only once it stood still.
    const run = await inStore(folder, startRun(application, "codex"));
    await inStore(folder, endRun(run, "ended"));
    assert.deepEqual(await waited(folder, application), ["next", undefined]);
  }));

void test("a job the person skipped and took up again says no time, as the skip is not when", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    await inStore(folder, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await inStore(folder, skipFit(application));
    await inStore(folder, moveApplication(application, "in_progress"));
    assert.deepEqual(await waited(folder, application), ["fit", undefined]);
  }));

void test("a copy that waits for a yes beside another one says no time", () =>
  inFolder(async (folder) => {
    const made = await readyFork(folder, await tailored(folder));
    assert.deepEqual(await waited(folder, made), ["agent", undefined]);
  }));
