// What an application waits on the person for, which a desktop notification names (T3_FEATURES).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { attentionOf, canWait } from "../src/attention.ts";
import { fillAgain, handBack, handOff } from "../src/fill.ts";
import { chooseCv, proposeCv } from "../src/fit.ts";
import { declineHelper } from "../src/helper-asks.ts";
import { forkHold } from "../src/fork-hold.ts";
import { goOnPast } from "../src/forks.ts";
import { startHelperRun } from "../src/helpers.ts";
import { noteHeld, noteHeldEnded, noteLetGo } from "../src/held-forms.ts";
import { waitForReset } from "../src/limit-waits.ts";
import { endYes } from "../src/limit-yes.ts";
import { waitsOrNext } from "../src/next-step.ts";
import { keepEmailDraft, preparePack } from "../src/pack.ts";
import { keepPostingAnswer } from "../src/postings.ts";
import { answerQuestion, askQuestion } from "../src/questions.ts";
import type { RunEndNote } from "../src/run-events.ts";
import { append, askSite, endRun, proposeRoute, startRun } from "../src/runs.ts";
import { approveTailoring, keepTailoring } from "../src/tailor.ts";
import { askForChanges } from "../src/tailor-ask.ts";
import { moveApplication } from "../src/tracking.ts";
import { approved, atTime, inStore, MINUTE, NOW } from "./filling.ts";
import { FIT, HOST, ON_SITE, REASONS, recorded } from "./fit-job.ts";
import { inFolder } from "./folder.ts";
import { approve, fork, holdKey, readyFork, tailored } from "./family.ts";
import { answerCard } from "./site-card.ts";

const waits = (folder: string, application: number) => inStore(folder, attentionOf(application));

void test("each card that waits is told of by its own name, until the person answers it", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder, false);
    assert.equal(await waits(folder, application), undefined);
    await inStore(folder, proposeRoute(runId, ON_SITE));
    await inStore(folder, askSite(runId, HOST));
    assert.deepEqual(await waits(folder, application), { kind: "site", key: `site:${runId}` });
    await inStore(folder, answerCard(application, { domain: HOST, confirmed: true }));
    assert.equal(await waits(folder, application), undefined);
    await inStore(folder, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    assert.deepEqual(await waits(folder, application), { kind: "fit", key: `fit:${runId}` });
    await inStore(folder, chooseCv(application, maps, "en"));
    assert.equal(await waits(folder, application), undefined);
    const patches = [{ kind: "replace_summary" as const, text: "Draws maps.", cites: [1] }];
    await inStore(folder, keepTailoring(runId, patches));
    assert.deepEqual(await waits(folder, application), {
      kind: "cvChanges",
      key: `cvChanges:${runId}`,
    });
  }));

void test("changes with comments wait on nobody while the agent works on them", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder, false);
    await inStore(folder, proposeRoute(runId, ON_SITE));
    await inStore(folder, askSite(runId, HOST));
    await inStore(folder, answerCard(application, { domain: HOST, confirmed: true }));
    await inStore(folder, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await inStore(folder, chooseCv(application, maps, "en"));
    const patches = [{ kind: "replace_summary" as const, text: "Draws maps.", cites: [1] }];
    await inStore(folder, keepTailoring(runId, patches));
    await inStore(folder, endRun(runId, "ended"));
    const review = { kind: "cvChanges", key: `cvChanges:${runId}` };
    const other = await inStore(folder, startRun(application, "codex"));
    // A turn on something else leaves the changes to the person.
    assert.deepEqual(await waits(folder, application), review);
    await inStore(folder, endRun(other, "ended"));
    const comments = [{ index: 0, line: "Draws maps.", text: "Shorter" }];
    await inStore(folder, askForChanges(application, { comments, dropped: [] }));
    assert.deepEqual(await waits(folder, application), review);
    const again = await inStore(folder, startRun(application, "codex"));
    assert.equal(await waits(folder, application), undefined);
    // The changes are still theirs to approve meanwhile.
    assert.equal(await inStore(folder, canWait(application)), true);
    await inStore(folder, endRun(again, "ended", { kind: "ended", reason: "byPerson" }));
    assert.deepEqual(await waits(folder, application), review);
  }));

void test("a run's questions are one thing to answer, and the next run's are another", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await inStore(folder, startRun(application, "codex"));
    const first = await inStore(folder, askQuestion(fill, { question: "When can you start?" }));
    const asked = { kind: "question", key: `question:${fill}` };
    assert.deepEqual(await waits(folder, application), asked);
    const second = await inStore(folder, askQuestion(fill, { question: "Which city?" }));
    assert.deepEqual(await waits(folder, application), asked);
    for (const number of [first, second])
      await inStore(folder, answerQuestion(application, { number, text: "Leeds", save: false }));
    assert.equal(await waits(folder, application), undefined);
    await inStore(folder, endRun(fill, "ended"));
    const next = await inStore(folder, startRun(application, "codex"));
    await inStore(folder, askQuestion(next, { question: "What hours can you work?" }));
    assert.deepEqual(await waits(folder, application), {
      kind: "question",
      key: `question:${next}`,
    });
  }));

void test("a helper that waits for a yes waits on the person until the answer, after a question", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await inStore(folder, startRun(application, "codex"));
    const asks = { harness: "claude", task: "Check the gaps.", asks: "claude" };
    const first = await inStore(folder, startHelperRun(run, asks));
    const second = await inStore(folder, startHelperRun(run, asks));
    const asked = { kind: "helper", key: `helper:${first.id}` };
    assert.deepEqual(await waits(folder, application), asked);
    const question = await inStore(folder, askQuestion(run, { question: "Which city?" }));
    assert.equal((await waits(folder, application))?.kind, "question");
    const answer = { number: question, text: "Leeds", save: false };
    await inStore(folder, answerQuestion(application, answer));
    await inStore(folder, declineHelper(application, first.id));
    assert.deepEqual(await waits(folder, application), { ...asked, key: `helper:${second.id}` });
    await inStore(folder, declineHelper(application, second.id));
    assert.equal(await waits(folder, application), undefined);
  }));

void test("a form handed over needs the person, or is ready, until the next turn starts", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const login = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, handOff(login, { reason: "login_required", message: "Sign in." }));
    assert.equal((await waits(folder, application))?.kind, "form");
    await inStore(folder, handBack(application));
    const last = await atTime(folder, NOW, startRun(application, "codex"));
    assert.equal(await waits(folder, application), undefined);
    await atTime(folder, NOW, handOff(last, { reason: "ready_to_submit", message: "Read it." }));
    assert.equal((await waits(folder, application))?.kind, "ready");
    await inStore(folder, moveApplication(application, "applied"));
    assert.equal(await waits(folder, application), undefined);
    assert.equal(await inStore(folder, canWait(application)), false);
  }));

void test("a form on its way to be filled again asks nothing, and one on a refused site is never ready", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, handOff(fill, { reason: "ready_to_submit", message: "Read it." }));
    await atTime(folder, NOW, endRun(fill, "ended"));
    assert.equal((await waits(folder, application))?.kind, "ready");
    assert.equal(await atTime(folder, NOW, fillAgain(application)), true);
    assert.equal(await waits(folder, application), undefined, "its fill is on its way");
    const other = await approved(folder);
    const next = await atTime(folder, NOW, startRun(other, "codex"));
    await atTime(folder, NOW, handOff(next, { reason: "ready_to_submit", message: "Read it." }));
    await atTime(folder, NOW, endRun(next, "ended"));
    await inStore(
      folder,
      append(next, [{ kind: "site", address: `https://${HOST}/form`, domain: HOST, at: "" }]),
    );
    await inStore(folder, append(next, [{ kind: "siteAnswer", confirmed: false, at: "" }]));
    assert.equal(await waits(folder, other), undefined);
  }));

const DRAFT = { to: "jobs@harbor-grid.example", subject: "Designer", body: "My CV is attached." };
const MADE = [
  [
    "email",
    "email",
    (folder: string, run: number) => Effect.asVoid(keepEmailDraft(folder, run, DRAFT)),
  ],
  [
    "pack",
    "board_only",
    (folder: string, run: number) =>
      Effect.asVoid(preparePack(folder, run, { answers: [], note: "Attach it." })),
  ],
] as const;
for (const [made, kind, keeps] of MADE)
  void test(`a ready ${made} says so, as no form stands filled in`, () =>
    inFolder(async (folder) => {
      const { application, runId, maps } = await recorded(folder, false);
      await inStore(folder, proposeRoute(runId, { kind, evidence: "The posting says so." }));
      await inStore(folder, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
      await inStore(folder, chooseCv(application, maps, "en"));
      await inStore(folder, keepTailoring(runId, []));
      await inStore(folder, approveTailoring(application, [], "resume.pdf"));
      await inStore(folder, keeps(folder, runId));
      const ready = { kind: "ready", key: `made:${runId}`, made };
      assert.deepEqual(await waits(folder, application), ready);
    }));

void test("a form a page sent waits for Send it until it ends", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await inStore(folder, startRun(application, "codex"));
    await inStore(folder, noteHeld(application, { form: "f1", site: HOST }));
    assert.deepEqual(await waits(folder, application), { kind: "form", key: "held:f1" });
    await inStore(folder, noteHeldEnded(application, { form: "f1", sent: false }));
    assert.equal(await waits(folder, application), undefined);
  }));

void test("ending or releasing a second form leaves the first one waiting", () =>
  inFolder(async (folder) => {
    const id = await approved(folder);
    await inStore(folder, startRun(id, "codex"));
    await inStore(folder, noteHeld(id, { form: "first", site: HOST }));
    await inStore(folder, noteHeld(id, { form: "second", site: HOST }));
    assert.deepEqual(await waits(folder, id), { kind: "form", key: "held:second" });
    await inStore(folder, noteHeldEnded(id, { form: "second", sent: false }));
    assert.deepEqual(await waits(folder, id), { kind: "form", key: "held:first" });
    await inStore(folder, noteHeld(id, { form: "third", site: HOST }));
    await inStore(folder, noteLetGo(id, "third"));
    assert.deepEqual(await waits(folder, id), { kind: "form", key: "held:first" });
    await inStore(folder, noteLetGo(id, "first"));
    assert.equal(await waits(folder, id), undefined);
  }));

void test("an application that was deleted waits on nothing", () =>
  inFolder(async (folder) => {
    assert.equal(await waits(folder, 41), undefined);
    assert.equal(await inStore(folder, canWait(41)), false);
  }));

const ENDS: readonly (readonly [string, RunEndNote | undefined, string | undefined])[] = [
  ["Codex stopping", { kind: "ended", reason: "stopped" }, "failed"],
  ["a provider to confirm", { kind: "provider", provider: "acme" }, "agent"],
  ["the person's Stop", { kind: "ended", reason: "byPerson" }, undefined],
  ["the person's Take control", { kind: "ended", reason: "tookControl" }, undefined],
  ["a closed posting", { kind: "ended", reason: "postingClosed" }, undefined],
  ["the app closing", { kind: "ended", reason: "stopped", cutOff: "agent" }, undefined],
  ["work done", undefined, undefined],
];
for (const [name, note, kind] of ENDS)
  void test(`a run ended by ${name} is ${kind === undefined ? "no news" : `told of as ${kind}`}`, () =>
    inFolder(async (folder) => {
      const application = await approved(folder);
      const run = await inStore(folder, startRun(application, "codex"));
      await inStore(folder, endRun(run, note === undefined ? "ended" : "failed", note));
      assert.equal((await waits(folder, application))?.kind, kind);
    }));

const stops: RunEndNote = { kind: "ended", reason: "stopped" };

/** An application whose agent stopped at `NOW`. */
async function stopped(folder: string) {
  const application = await approved(folder);
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, endRun(run, "failed", stops));
  assert.deepEqual(await waits(folder, application), { kind: "failed", key: `ended:${run}` });
  return application;
}

for (const status of ["ready", "in_progress", "needs_you"] as const)
  void test(`a move to ${status} ends what the run before it asked, until the next one stops`, () =>
    inFolder(async (folder) => {
      const application = await stopped(folder);
      // Saved as In progress, it shows Needs you, so the person can choose In progress too.
      await atTime(folder, NOW + MINUTE, moveApplication(application, status));
      assert.equal(await waits(folder, application), undefined);
      assert.equal(await inStore(folder, waitsOrNext(application)), undefined);
      const again = await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
      await atTime(folder, NOW + 2 * MINUTE, endRun(again, "failed", stops));
      assert.deepEqual(await waits(folder, application), { kind: "failed", key: `ended:${again}` });
    }));

void test("an old failure is no news once the application comes back from Applied", () =>
  inFolder(async (folder) => {
    const application = await stopped(folder);
    await atTime(folder, NOW + MINUTE, moveApplication(application, "applied"));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "in_progress"));
    assert.equal(await waits(folder, application), undefined);
  }));

void test("a status set before the agent stopped leaves what it asks", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW, moveApplication(application, "ready"));
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW + MINUTE, endRun(run, "failed", stops));
    assert.equal((await waits(folder, application))?.kind, "failed");
  }));

void test("a handed-over form gives way to the person's status, and a question does not", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, handOff(run, { reason: "login_required", message: "Sign in." }));
    await atTime(folder, NOW, endRun(run, "ended"));
    await atTime(folder, NOW + MINUTE, moveApplication(application, "ready"));
    assert.equal(await waits(folder, application), undefined);
    assert.equal(await inStore(folder, waitsOrNext(application)), undefined);
    const asks = await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 2 * MINUTE, askQuestion(asks, { question: "Which city?" }));
    await atTime(folder, NOW + 2 * MINUTE, endRun(asks, "ended"));
    await atTime(folder, NOW + 3 * MINUTE, moveApplication(application, "in_progress"));
    assert.equal((await waits(folder, application))?.kind, "question");
  }));

void test("a form ready to submit stays ready when the person says so too", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, handOff(run, { reason: "ready_to_submit", message: "Read it." }));
    await atTime(folder, NOW, endRun(run, "ended"));
    await atTime(folder, NOW + MINUTE, moveApplication(application, "applied"));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "ready"));
    assert.equal((await waits(folder, application))?.kind, "ready");
    await atTime(folder, NOW + 3 * MINUTE, moveApplication(application, "in_progress"));
    assert.equal(await waits(folder, application), undefined);
  }));

void test("one that goes on by itself at the reset of a usage limit waits on nobody until then", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const resetsAt = new Date(NOW + 60 * 60_000).toISOString();
    const reached: RunEndNote = { kind: "ended", reason: "usageLimit", resetsAt };
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, endRun(run, "failed", reached));
    const failed = { kind: "failed", key: `ended:${run}` };
    assert.deepEqual(await waits(folder, application), failed);
    assert.equal(await atTime(folder, NOW, waitForReset(application, run)), true);
    assert.equal(await waits(folder, application), undefined);
    // Called off, or no longer kept, it needs the person again.
    await inStore(folder, endYes(application));
    assert.deepEqual(await waits(folder, application), failed);
  }));

void test("an application whose posting closed before the person applied waits on nothing", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await inStore(folder, startRun(application, "codex"));
    await inStore(folder, askQuestion(fill, { question: "When can you start?" }));
    assert.equal((await waits(folder, application))?.kind, "question");
    await inStore(folder, keepPostingAnswer(application, "closed"));
    assert.equal(await waits(folder, application), undefined);
  }));

void test("a copy whose look for another site stopped tells of that, not of the form it may not ask for", () =>
  inFolder(async (folder) => {
    const made = await fork(folder, await tailored(folder));
    await approve(folder, made, [0]);
    await atTime(folder, NOW, answerCard(made, { domain: HOST, confirmed: false }));
    const again = await atTime(folder, NOW, startRun(made, "codex"));
    // It found the form's page, and stopped before its site card.
    await atTime(folder, NOW, proposeRoute(again, ON_SITE));
    await atTime(folder, NOW, endRun(again, "failed", { kind: "ended", reason: "stopped" }));
    assert.deepEqual(await waits(folder, made), { kind: "failed", key: `ended:${String(again)}` });
  }));

void test("a fork whose form is not asked for waits on the computer, and one beside a sent one too", () =>
  inFolder(async (folder) => {
    const first = await tailored(folder);
    const made = await readyFork(folder, first);
    const hold = await inStore(folder, forkHold(made));
    assert.ok(hold);
    assert.deepEqual([hold.form, hold.sent], [true, []]);
    assert.deepEqual(await waits(folder, made), { kind: "agent", key: `hold:${hold.key}` });
    assert.equal(await waits(folder, first), undefined);
    await inStore(folder, moveApplication(made, "applied"));
    const sent = await inStore(folder, forkHold(first));
    assert.ok(sent);
    assert.deepEqual(sent.sent, [{ id: made, state: "sent" }]);
    assert.deepEqual(await waits(folder, first), { kind: "agent", key: `hold:${sent.key}` });
    assert.equal(await waits(folder, made), undefined);
    await inStore(folder, goOnPast(first, await holdKey(folder, first)));
    assert.equal(await waits(folder, first), undefined);
  }));
