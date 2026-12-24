// What a run with the person's own setup asks them before it acts, and what is kept of it
// (ARCHITECTURE §3.3): that it asked, and how that ended.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { addApplication, listApplications } from "../src/applications.ts";
import {
  answerAdding,
  answerApproval,
  askApproval,
  endTurn,
  NoSuchApproval,
  yesNotHeard,
} from "../src/approvals.ts";
import { attentionOf } from "../src/attention.ts";
import { handOff } from "../src/fill.ts";
import { chooseCv, proposeCv } from "../src/fit.ts";
import { declineHelper } from "../src/helper-asks.ts";
import { startHelperRun } from "../src/helpers.ts";
import { answerQuestion, askQuestion } from "../src/questions.ts";
import { cutOff, endWorkingRuns } from "../src/resume.ts";
import { endRun, RunEnded, runsOf, startRun } from "../src/runs.ts";
import { moveApplication } from "../src/tracking.ts";
import { approved, atTime, failure, inStore, iso, lastEvents, NOW, status } from "./filling.ts";
import { FIT, REASONS, recorded } from "./fit-job.ts";
import { inFolder } from "./folder.ts";

const at = iso(NOW);
const waits = (folder: string, application: number) => inStore(folder, attentionOf(application));

/** An application whose fill asked to run a command. */
const asked = async (folder: string) => {
  const application = await approved(folder);
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  const number = await atTime(folder, NOW, askApproval(run, { asks: "command" }));
  return { application, run, number };
};

void test("a request waits on the person, and their yes puts the agent back to work", () =>
  inFolder(async (folder) => {
    const { application, run, number } = await asked(folder);
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.deepEqual(await waits(folder, application), {
      kind: "approval",
      key: `approval:${run}:1`,
      request: true,
    });
    await atTime(folder, NOW, answerApproval(run, number, "allowed"));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.equal(await waits(folder, application), undefined);
    assert.deepEqual(await lastEvents(folder, application, 2), [
      { kind: "approval", number: 1, asks: "command", at },
      { kind: "approvalAnswer", number: 1, answer: "allowed", at },
    ]);
  }));

const JOB = { company: "Orchard Lane", role: "Designer" };

void test("a yes to a suggested application is kept with what it added, or neither is", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await atTime(folder, NOW, startRun(application, "claude"));
    const asking = askApproval(run, { asks: "application", job: JOB });
    const number = await atTime(folder, NOW, asking);
    assert.deepEqual(await waits(folder, application), {
      kind: "approval",
      key: `approval:${run}:1`,
      request: true,
      suggestion: true,
    });
    const add = addApplication({
      company: JOB.company,
      roleTitle: JOB.role,
      location: null,
      sourceUrl: null,
      status: "needs_you",
    });
    const fails = Effect.andThen(add, Effect.fail("no room"));
    assert.equal(await failure(folder, answerAdding(run, number, fails)), "no room");
    assert.equal((await inStore(folder, listApplications)).length, 1);
    const asks = { kind: "approval", number: 1, asks: "application" };
    assert.deepEqual(await lastEvents(folder, application, 1), [{ ...asks, job: JOB, at }]);

    const added = await atTime(folder, NOW, answerAdding(run, number, add));
    const ids = (await inStore(folder, listApplications)).map(({ id }) => id);
    assert.deepEqual(new Set(ids), new Set([application, added]));
    // The run names it by its id alone, so its delete takes the name along.
    assert.deepEqual(await lastEvents(folder, application, 2), [
      { ...asks, at },
      { kind: "approvalAnswer", number: 1, answer: "allowed", added, at },
    ]);
  }));

void test("steps in the page wait for a yes, and a yes the page overtook is kept as such", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await atTime(folder, NOW, startRun(application, "claude"));
    const number = await atTime(folder, NOW, askApproval(run, { asks: "steps" }));
    assert.deepEqual(await waits(folder, application), {
      kind: "approval",
      key: `approval:${run}:1`,
      request: true,
    });
    await atTime(folder, NOW, answerApproval(run, number, "overtaken"));
    assert.deepEqual(await lastEvents(folder, application, 2), [
      { kind: "approval", number: 1, asks: "steps", at },
      { kind: "approvalAnswer", number: 1, answer: "overtaken", at },
    ]);
  }));

void test("a question of the agent's own setup waits as a question, not as a permission", () =>
  inFolder(async (folder) => {
    const { application, run, number } = await asked(folder);
    const second = await atTime(folder, NOW, askApproval(run, { asks: "questions" }));
    const [first, then] = [`approval:${run}:${number}`, `approval:${run}:${second}`];
    assert.deepEqual(await waits(folder, application), {
      kind: "approval",
      key: first,
      request: true,
    });
    await atTime(folder, NOW, answerApproval(run, number, "refused"));
    assert.deepEqual(await waits(folder, application), {
      kind: "question",
      key: then,
      request: true,
    });
  }));

void test("a yes its agent was gone for is corrected, also once the run is over", () =>
  inFolder(async (folder) => {
    const { application, run, number } = await asked(folder);
    await atTime(folder, NOW, answerApproval(run, number, "allowed"));
    const second = await atTime(folder, NOW, askApproval(run, { asks: "files" }));
    await atTime(folder, NOW, answerApproval(run, second, "allowed"));
    await inStore(folder, endTurn(run, "ended"));
    await inStore(folder, yesNotHeard(run, second));
    assert.deepEqual(await lastEvents(folder, application, 4), [
      { kind: "approval", number: 1, asks: "command", at },
      { kind: "approvalAnswer", number: 1, answer: "allowed", at },
      { kind: "approval", number: 2, asks: "files", at },
      { kind: "approvalAnswer", number: 2, answer: "unanswered", at },
    ]);
  }));

void test("a request of an MCP server keeps the server's name, and the next one is news", () =>
  inFolder(async (folder) => {
    const { application, run, number } = await asked(folder);
    await inStore(folder, answerApproval(run, number, "refused"));
    const second = await atTime(
      folder,
      NOW,
      askApproval(run, { asks: "server", server: "trail-notes" }),
    );
    assert.equal(second, 2);
    assert.equal((await waits(folder, application))?.key, `approval:${run}:2`);
    assert.deepEqual(await lastEvents(folder, application, 1), [
      { kind: "approval", number: 2, asks: "server", server: "trail-notes", at },
    ]);
  }));

void test("one request takes one answer", () =>
  inFolder(async (folder) => {
    const { application, run, number } = await asked(folder);
    await inStore(folder, answerApproval(run, number, "refused"));
    const again = await failure(folder, answerApproval(run, number, "allowed"));
    assert.ok(again instanceof NoSuchApproval);
    const other = await failure(folder, answerApproval(run, 7, "allowed"));
    assert.ok(other instanceof NoSuchApproval);
    const answers = (await inStore(folder, runsOf(application))).flatMap((each) =>
      each.events.filter((event) => event.kind === "approvalAnswer"),
    );
    assert.equal(answers.length, 1);
  }));

void test("a run that ended takes no request and no answer", () =>
  inFolder(async (folder) => {
    const { run, number } = await asked(folder);
    await inStore(folder, endRun(run, "ended"));
    assert.ok((await failure(folder, answerApproval(run, number, "allowed"))) instanceof RunEnded);
    assert.ok((await failure(folder, askApproval(run, { asks: "files" }))) instanceof RunEnded);
  }));

void test("a turn that ends leaves its request unanswered, before why it ended", () =>
  inFolder(async (folder) => {
    const { application, run } = await asked(folder);
    await atTime(folder, NOW, endTurn(run, "ended", { kind: "ended", reason: "byPerson" }));
    assert.deepEqual(await lastEvents(folder, application, 3), [
      { kind: "approval", number: 1, asks: "command", at },
      { kind: "approvalAnswer", number: 1, answer: "unanswered", at },
      { kind: "ended", reason: "byPerson", at },
    ]);
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.equal(await waits(folder, application), undefined);
  }));

void test("a request the app closed on is unanswered at the next start", () =>
  inFolder(async (folder) => {
    const { application } = await asked(folder);
    await atTime(folder, NOW, endWorkingRuns);
    assert.deepEqual((await lastEvents(folder, application, 2))?.[0], {
      kind: "approvalAnswer",
      number: 1,
      answer: "unanswered",
      at,
    });
    const last = (await inStore(folder, runsOf(application))).at(-1);
    assert.equal(cutOff(last), "agent");
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
  }));

void test("another answer leaves the application waiting while a request does", () =>
  inFolder(async (folder) => {
    const { application, run, number } = await asked(folder);
    const question = await inStore(folder, askQuestion(run, { question: "Which city?" }));
    const words = { number: question, text: "Leeds", save: false };
    await inStore(folder, answerQuestion(application, words));
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    await inStore(folder, answerApproval(run, number, "allowed"));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
  }));

void test("a yes leaves the application waiting on what else waits", () =>
  inFolder(async (folder) => {
    const { run, number } = await asked(folder);
    await inStore(folder, askQuestion(run, { question: "Which city?" }));
    await inStore(folder, answerApproval(run, number, "allowed"));
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
  }));

void test("a request comes before a helper that waits for a yes, and its answer puts the agent to work", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    const asks = { harness: "claude", task: "Check the gaps.", asks: "claude" };
    const helper = await inStore(folder, startHelperRun(run, asks));
    const ofHelper = { kind: "helper", key: `helper:${helper.id}` };
    assert.deepEqual(await waits(folder, application), ofHelper);
    // The agent works on while its helper waits, and stands still while its own request does.
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    const number = await inStore(folder, askApproval(run, { asks: "command" }));
    assert.equal((await waits(folder, application))?.kind, "approval");
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);

    await inStore(folder, answerApproval(run, number, "allowed"));
    assert.deepEqual(await waits(folder, application), ofHelper);
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);

    await inStore(folder, askApproval(run, { asks: "files" }));
    await inStore(folder, declineHelper(application, helper.id));
    assert.equal((await waits(folder, application))?.kind, "approval");
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
  }));

void test("a CV the person picks while a request waits leaves it waiting", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    await inStore(folder, askApproval(runId, { asks: "permissions" }));
    await inStore(folder, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await inStore(folder, chooseCv(application, maps, "en"));
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    await inStore(folder, answerApproval(runId, 1, "allowed"));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
  }));

void test("a form ready to submit stays ready through a late request", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await inStore(folder, startRun(application, "codex"));
    await inStore(folder, handOff(run, { reason: "ready_to_submit", message: "Read it." }));
    const number = await inStore(folder, askApproval(run, { asks: "command" }));
    assert.equal((await waits(folder, application))?.kind, "approval");
    await inStore(folder, answerApproval(run, number, "refused"));
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
  }));

void test("an application the person moved out of work stays where they put it", () =>
  inFolder(async (folder) => {
    const { application, run } = await asked(folder);
    await inStore(folder, moveApplication(application, "applied"));
    await inStore(folder, endTurn(run, "ended"));
    assert.deepEqual(await status(folder), [{ status: "applied" }]);
  }));

void test("a run an older build ended over a request holds no later answer back", () =>
  inFolder(async (folder) => {
    const { application, run } = await asked(folder);
    await inStore(folder, endRun(run, "ended"));
    const next = await inStore(folder, startRun(application, "codex"));
    const question = await inStore(folder, askQuestion(next, { question: "Which city?" }));
    const words = { number: question, text: "Leeds", save: false };
    await inStore(folder, answerQuestion(application, words));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.equal(await waits(folder, application), undefined);
  }));
