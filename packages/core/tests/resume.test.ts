// Which applications go on by themselves after a quit or a crash, and which wait for Continue
// (ROADMAP, Phase 2).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication, type NewApplication } from "../src/applications.ts";
import { handOff } from "../src/fill.ts";
import { noteDownload } from "../src/downloads.ts";
import { chooseCv, dueTurn, proposeCv } from "../src/fit.ts";
import { keepMessage } from "../src/messages.ts";
import { noteHeld } from "../src/held-forms.ts";
import { leaveLine } from "../src/leave-line.ts";
import { askQuestion, pauseQuestions } from "../src/questions.ts";
import {
  cutOff,
  endWorkingRuns,
  goesOn,
  leftOver,
  leftToContinue,
  leftToPerson,
  tabWithPerson,
  waitForContinue,
} from "../src/resume.ts";
import {
  addRunEvent,
  askSite,
  endRun,
  keepFound,
  proposeRoute,
  rewrite,
  runsOf,
  startRun,
} from "../src/runs.ts";
import { startHelperRun } from "../src/helpers.ts";
import { noteMaybeSent } from "../src/sent-forms.ts";
import { setSnoozed } from "../src/threads.ts";
import { moveApplication } from "../src/tracking.ts";
import { joinLine } from "../src/waiting-line.ts";
import { approved, atTime, HOST, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { FIT, ON_SITE, REASONS, recorded } from "./fit-job.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const WORDS: NewApplication = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: null,
  status: "in_progress",
};
const LINK = "https://jobs.example.com/kestrel-maps/frontend";
const LATER = NOW + 10 * MINUTE;

/** The applications that go on by themselves when the app starts at `at`. */
const goingOn = (folder: string, at = LATER) =>
  atTime(folder, at, Effect.andThen(endWorkingRuns, goesOn));
const next = (folder: string, application: number) => inStore(folder, leftOver(application));

void test("a first turn the app left at work goes on at the next start, with its link", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication({ ...WORDS, sourceUrl: LINK }));
    await atTime(folder, NOW, startRun(application, "codex"));
    assert.deepEqual(await goingOn(folder), [{ application, link: LINK }]);
  }));

void test("a turn the app cut off goes on though a file its page gave is noted after its end", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication({ ...WORDS, sourceUrl: LINK }));
    await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, LATER, endWorkingRuns);
    await atTime(folder, LATER, noteDownload(application, { file: "terms.pdf", kept: true }));
    assert.deepEqual(await goingOn(folder), [{ application, link: LINK }]);
  }));

void test("a search the app closed on waits for a press, which names who gets the words", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(WORDS));
    await atTime(folder, NOW, keepMessage(application, "Kestrel Maps, Frontend Engineer"));
    await atTime(folder, NOW, startRun(application, "codex"));
    assert.deepEqual(await goingOn(folder), []);
    assert.equal(await inStore(folder, dueTurn(application)), "search");
  }));

void test("a run that ended, or that the person stopped, goes on only by their press", () =>
  inFolder(async (folder) => {
    const { application, runId } = await recorded(folder, false);
    await atTime(
      folder,
      NOW + MINUTE,
      endRun(runId, "ended", { kind: "ended", reason: "byPerson" }),
    );
    assert.deepEqual(await goingOn(folder), []);
    const failed = await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    await atTime(
      folder,
      NOW + 3 * MINUTE,
      endRun(failed, "failed", { kind: "ended", reason: "stopped" }),
    );
    assert.deepEqual(await goingOn(folder), []);
  }));

void test("a turn cut off while a card waits on the person starts nothing", () =>
  inFolder(async (folder) => {
    const { runId } = await recorded(folder, false);
    await atTime(folder, NOW, proposeRoute(runId, ON_SITE));
    await atTime(folder, NOW, askSite(runId, "apply.workable.example"));
    assert.deepEqual(await goingOn(folder), []);
  }));

void test("a fill the app left at work goes on, and one that handed the form over does not", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    assert.deepEqual(await goingOn(folder), [{ application, link: LINK }]);
    const fill = await atTime(folder, NOW + 20 * MINUTE, startRun(application, "codex"));
    await atTime(
      folder,
      NOW + 21 * MINUTE,
      handOff(fill, { reason: "login_required", message: "Sign in, then hand back." }),
    );
    assert.deepEqual(await goingOn(folder, NOW + 30 * MINUTE), []);
  }));

void test("a fill the app left after the person sent a form that may have arrived waits for Continue", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + MINUTE, noteMaybeSent(application, "apply.workable.example"));
    assert.deepEqual(await goingOn(folder), []);
  }));

void test("a snoozed application and one out of work stay as they are", () =>
  inFolder(async (folder) => {
    const add = () => atTime(folder, NOW, addApplication({ ...WORDS, sourceUrl: LINK }));
    const [snoozed, archived, woken] = [await add(), await add(), await add()];
    for (const id of [snoozed, archived, woken]) await atTime(folder, NOW, startRun(id, "codex"));
    await atTime(folder, NOW, setSnoozed(snoozed, iso(LATER + MINUTE)));
    await atTime(folder, NOW, moveApplication(archived, "archived"));
    await atTime(folder, NOW, setSnoozed(woken, iso(LATER - MINUTE)));
    assert.deepEqual(await goingOn(folder), [{ application: woken, link: LINK }]);
  }));

void test("the applications go on in the order their runs started", () =>
  inFolder(async (folder) => {
    const add = () => atTime(folder, NOW, addApplication({ ...WORDS, sourceUrl: LINK }));
    const [first, second] = [await add(), await add()];
    const parent = await atTime(folder, NOW, startRun(second, "codex"));
    await atTime(folder, NOW, startRun(first, "codex"));
    await atTime(folder, NOW, startHelperRun(parent, { harness: "claude" }));
    assert.deepEqual(
      (await goingOn(folder)).map(({ application }) => application),
      [second, first],
    );
  }));

void test("a long first turn counts toward four closures in five minutes", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, addApplication({ ...WORDS, sourceUrl: LINK }));
    await atTime(folder, NOW, startRun(id, "codex"));
    for (const minute of [10, 11, 12]) {
      const at = NOW + minute * MINUTE;
      assert.equal((await goingOn(folder, at)).length, 1);
      await atTime(folder, at, startRun(id, "codex"));
    }
    assert.deepEqual(await goingOn(folder, NOW + 13 * MINUTE), []);
  }));

void test("a turn cut off four times within five minutes waits for Continue", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication({ ...WORDS, sourceUrl: LINK }));
    for (const minute of [0, 1, 2]) {
      await atTime(folder, NOW + minute * MINUTE, startRun(application, "codex"));
      assert.equal((await goingOn(folder, NOW + minute * MINUTE + 1)).length, 1);
    }
    await atTime(folder, NOW + 3 * MINUTE, startRun(application, "codex"));
    assert.deepEqual(await goingOn(folder, NOW + 3 * MINUTE + 1), []);
    // Cut off again hours later, it is no loop.
    await atTime(folder, NOW + 300 * MINUTE, startRun(application, "codex"));
    assert.equal((await goingOn(folder, NOW + 301 * MINUTE)).length, 1);
  }));

void test("a search that kept its link and never started the next turn is left over", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(WORDS));
    await atTime(folder, NOW, keepMessage(application, "Frontend at Kestrel Maps"));
    const search = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW + MINUTE, keepFound(application, search, LINK));
    await atTime(folder, NOW + MINUTE, endRun(search, "ended"));
    assert.equal(await next(folder, application), true);
    // Nothing tells when the app closed, so the person presses Continue.
    assert.deepEqual(await goingOn(folder), []);
    const job = await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    await atTime(
      folder,
      NOW + 3 * MINUTE,
      endRun(job, "failed", { kind: "ended", reason: "stopped" }),
    );
    assert.equal(await next(folder, application), false);
  }));

void test("a turn the person's choice made due and nothing started is left over", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW, endRun(runId, "ended"));
    assert.equal(await next(folder, application), false);
    await atTime(folder, NOW + MINUTE, chooseCv(application, maps, "en"));
    assert.equal(await next(folder, application), true);
  }));

void test("the form of a fill is the person's to hand back, so it is never left over", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    assert.equal(await next(folder, application), false);
  }));

void test("a run of a backup to be restored waits for Continue, and one cut off later goes on", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication({ ...WORDS, sourceUrl: LINK }));
    await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, LATER, Effect.andThen(endWorkingRuns, waitForContinue));
    assert.deepEqual(await goingOn(folder), []);
    await atTime(folder, LATER, startRun(application, "codex"));
    assert.deepEqual(await goingOn(folder, LATER + MINUTE), [{ application, link: LINK }]);
  }));

void test("one that joined the line since waits for Continue, as does one taken out of it", () =>
  inFolder(async (folder) => {
    const [waits, left] = [
      await atTime(folder, NOW, addApplication({ ...WORDS, sourceUrl: LINK })),
      await atTime(folder, NOW, addApplication({ ...WORDS, sourceUrl: `${LINK}-2` })),
    ];
    for (const one of [waits, left]) await atTime(folder, NOW, startRun(one, "codex"));
    assert.equal((await goingOn(folder)).length, 2);
    // They joined at that start, and the app closed before their turn came.
    for (const one of [waits, left]) await atTime(folder, LATER, joinLine(one, {}));
    await atTime(folder, LATER, Effect.andThen(leaveLine(left), leftToContinue(left)));
    assert.deepEqual(await goingOn(folder, LATER + MINUTE), []);
    // A turn that began since is one the app closed on again.
    await atTime(folder, LATER + MINUTE, startRun(waits, "codex"));
    assert.deepEqual(
      (await goingOn(folder, LATER + 2 * MINUTE)).map(({ application }) => application),
      [waits],
    );
  }));

void test("a run of a backup written with other spaces waits for Continue too", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication({ ...WORDS, sourceUrl: LINK }));
    await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, LATER, endWorkingRuns);
    await inStore(
      folder,
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`UPDATE agent_runs SET events_json = replace(events_json, '":"', '" : "')`,
      ),
    );
    await inStore(folder, waitForContinue);
    assert.deepEqual(await goingOn(folder), []);
    assert.equal(cutOff((await inStore(folder, runsOf(application))).at(-1)), "person");
  }));

void test("at start, a run the app left at work ends as cut off, and a run that ended stays", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication({ ...WORDS, sourceUrl: LINK }));
    const runId = await atTime(folder, NOW, startRun(application, "codex"));
    const done = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW + MINUTE, endRun(done, "ended"));
    await atTime(folder, NOW + 2 * MINUTE, endWorkingRuns);
    const [left, ended] = await inStore(folder, runsOf(application));
    assert.deepEqual(
      [left?.id, left?.state, left?.endedAt],
      [runId, "failed", iso(NOW + 2 * MINUTE)],
    );
    assert.deepEqual(left?.events, [
      { kind: "ended", reason: "stopped", cutOff: "agent", at: iso(NOW + 2 * MINUTE) },
    ]);
    assert.deepEqual(
      [ended?.state, ended?.endedAt, ended?.events],
      ["ended", iso(NOW + MINUTE), []],
    );
  }));

void test("a form handed over as ready stays the person's when the app closes before its turn ends", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    const ready = { reason: "ready_to_submit" as const, message: "Read it, then press Submit." };
    await atTime(folder, NOW + 2 * MINUTE, handOff(fill, ready));
    await atTime(folder, NOW + 3 * MINUTE, keepMessage(application, "Is the phone number right?"));
    assert.deepEqual(await goingOn(folder), []);
  }));

void test("a fill whose tab the person had when the app crashed waits for Continue", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 2 * MINUTE, tabWithPerson(application));
    assert.deepEqual(await goingOn(folder), []);
    const run = (await inStore(folder, runsOf(application))).at(-1);
    assert.equal(cutOff(run), "person");
  }));

type Step = (application: number, run: number) => Parameters<typeof inStore>[1];
const stop: Step = (_application, run) =>
  endRun(run, "ended", { kind: "ended", reason: "byPerson" });
const well: Step = (_application, run) => endRun(run, "ended");
const READY = { reason: "ready_to_submit", message: "Read the form and press Submit." } as const;
const question = { question: "When can you start?", draft: "In March" };

/** Whether a fill that went through `steps` left the tab to the person. */
const LEAVES: readonly (readonly [string, boolean, ...Step[]])[] = [
  ["ended well", false, well],
  ["was stopped with a question asked", false, (_id, run) => askQuestion(run, question), stop],
  // The guard refused a button, and the agent handed nothing over.
  ["was refused a button and stopped", true, tabWithPerson, stop],
  ["held a form and was stopped", true, (id) => noteHeld(id, { form: "a", site: HOST }), stop],
  ["handed the form over and was stopped", true, (_id, run) => handOff(run, READY), stop],
  ["was taken", true, (_id, run) => endRun(run, "ended", { kind: "ended", reason: "tookControl" })],
  [
    "was stopped by Send it",
    true,
    (_id, run) => endRun(run, "ended", { kind: "ended", reason: "byPerson", sentForm: true }),
  ],
  [
    "was stopped as its question waited",
    true,
    (_id, run) => askQuestion(run, question),
    (id, run) => pauseQuestions(id, run),
    stop,
  ],
];

for (const [name, theirs, ...steps] of LEAVES)
  void test(`a fill that ${name} leaves the tab to the ${theirs ? "person" : "agent"}`, () =>
    inFolder(async (folder) => {
      const application = await approved(folder);
      const run = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
      for (const step of steps) await inStore(folder, step(application, run));
      assert.equal(await inStore(folder, leftToPerson(application)), theirs);
      // A turn that fails before it reads the page leaves the tab as it was.
      const early = await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
      await inStore(folder, endRun(early, "failed", { kind: "ended", reason: "stopped" }));
      assert.equal(await inStore(folder, leftToPerson(application)), theirs);
      const later = await atTime(folder, NOW + 3 * MINUTE, startRun(application, "codex"));
      await inStore(folder, addRunEvent(later, { kind: "call", did: "readPage", came: "done" }));
      await inStore(folder, endRun(later, "failed", { kind: "ended", reason: "stopped" }));
      assert.equal(await inStore(folder, leftToPerson(application)), false);
    }));

void test("a turn the person stopped took the form back only once it was on the page", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const ready = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    await inStore(folder, handOff(ready, READY));
    await inStore(folder, well(application, ready));
    // A turn that compares CVs has no page, so the form is still the person's.
    const early = await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    await inStore(folder, stop(application, early));
    assert.equal(await inStore(folder, leftToPerson(application)), true);
    const later = await atTime(folder, NOW + 3 * MINUTE, startRun(application, "codex"));
    await inStore(folder, addRunEvent(later, { kind: "call", did: "readPage", came: "done" }));
    await inStore(folder, stop(application, later));
    assert.equal(await inStore(folder, leftToPerson(application)), false);
  }));

void test("a stopped fill that keeps an event of a newer build leaves the tab to the person", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    await inStore(folder, stop(application, run));
    await inStore(
      folder,
      rewrite(run, (saved) => [{ kind: "ofANewerBuild", at: iso(NOW) }, ...saved]),
    );
    assert.equal(await inStore(folder, leftToPerson(application)), true);
  }));

void test("an application whose first turn never started offers Continue, until it leaves work", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication({ ...WORDS, sourceUrl: LINK }));
    assert.equal(await next(folder, application), true);
    await inStore(folder, moveApplication(application, "archived"));
    assert.equal(await next(folder, application), false);
  }));
