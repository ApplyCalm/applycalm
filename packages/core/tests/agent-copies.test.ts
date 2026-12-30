// What an agent may suggest of copies of its own application (ARCHITECTURE §3.6), and a yes that is
// kept together with the copy it makes. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { cvBackTo, noCopyNow, NotForOriginal, useInOriginal } from "../src/agent-copies.ts";
import { addApplication, listApplications } from "../src/applications.ts";
import { answerApproval, answerWith, askApproval } from "../src/approvals.ts";
import { attentionOf } from "../src/attention.ts";
import { bringBack, keepOwnCv } from "../src/bring-back.ts";
import { forkWith } from "../src/forks.ts";
import { keepPostingAnswer } from "../src/postings.ts";
import { runsOf, startRun } from "../src/runs.ts";
import { waitingTailoring } from "../src/tailor.ts";
import { moveApplication } from "../src/tracking.ts";
import {
  approve,
  atTime,
  CHANGES,
  fork,
  inStore,
  kinds,
  MINUTE,
  NOW,
  readyFork,
  tailored,
  yes,
} from "./family.ts";
import { failure, iso, KESTREL } from "./filling.ts";
import { inFolder } from "./folder.ts";

const LATER = NOW + 2 * MINUTE;

const lastEvents = async (folder: string, application: number, many: number) =>
  (await inStore(folder, runsOf(application))).flatMap(({ events }) => events).slice(-many);

void test("an application can be copied once its CV and its form are known, while the job is open", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    assert.equal(await inStore(folder, noCopyNow(id)), undefined);
    const fresh = await atTime(folder, NOW, addApplication(KESTREL));
    assert.equal(await inStore(folder, noCopyNow(fresh)), "early");
    await inStore(folder, keepPostingAnswer(id, "closed"));
    assert.equal(await inStore(folder, noCopyNow(id)), "closed");
  }));

void test("a CV goes to the original once approved in its copy, and says why not otherwise", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    assert.deepEqual(await inStore(folder, cvBackTo(id)), { refused: "none" });
    const made = await fork(folder, id);
    await yes(folder, made);
    assert.deepEqual(await inStore(folder, cvBackTo(made)), { refused: "unapproved" });
    await approve(folder, made, [0]);
    assert.deepEqual(await inStore(folder, cvBackTo(made)), { to: id });
    await atTime(folder, LATER, startRun(id, "codex"));
    assert.deepEqual(await inStore(folder, cvBackTo(made)), { refused: "working" });
    await inStore(folder, moveApplication(id, "archived"));
    assert.deepEqual(await inStore(folder, cvBackTo(made)), { refused: "archived" });
  }));

void test("a CV that waits for the person in the original makes no way for an agent's suggestion", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const first = await readyFork(folder, id);
    const second = await readyFork(folder, id);
    await atTime(folder, LATER, bringBack(first));
    const before = await kinds(folder, id);
    assert.deepEqual(await inStore(folder, cvBackTo(second)), { refused: "reviewing" });
    const refusal = await failure(folder, useInOriginal(second));
    assert.ok(refusal instanceof NotForOriginal);
    assert.equal(refusal.reason, "reviewing");
    assert.deepEqual(await kinds(folder, id), before);
    await atTime(folder, LATER, keepOwnCv(id));
    assert.equal(await atTime(folder, LATER, useInOriginal(second)), id);
  }));

void test("a yes to a copy is kept with the copy, or neither is", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const run = await atTime(folder, LATER, startRun(id, "codex"));
    const number = await atTime(folder, LATER, askApproval(run, { asks: "copy" }));
    assert.deepEqual(await inStore(folder, attentionOf(id)), {
      kind: "approval",
      key: `approval:${run}:1`,
      request: true,
      suggestion: true,
      ofCopy: "copy",
    });
    const kept = (made: number) => answerApproval(run, number, { added: made });
    const fails = (made: number) => Effect.andThen(kept(made), Effect.fail("no room"));
    assert.equal(await failure(folder, forkWith(folder, id, fails)), "no room");
    assert.equal((await inStore(folder, listApplications)).length, 1);
    const at = iso(LATER);
    const asked = { kind: "approval", number: 1, asks: "copy", at };
    assert.deepEqual(await lastEvents(folder, id, 1), [asked]);

    const made = await atTime(folder, LATER, forkWith(folder, id, kept));
    assert.deepEqual(await lastEvents(folder, id, 2), [
      asked,
      { kind: "approvalAnswer", number: 1, answer: "allowed", added: made, at },
    ]);
    // The copy starts with nothing the agent of the first one asked.
    assert.ok(!(await kinds(folder, made)).some((kind) => kind.startsWith("approval")));
  }));

void test("a yes to use the CV is kept with the CV in the original, or neither is", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await readyFork(folder, id);
    const run = await atTime(folder, LATER, startRun(made, "codex"));
    const number = await atTime(folder, LATER, askApproval(run, { asks: "cvBack", to: id }));
    const waits = await inStore(folder, attentionOf(made));
    assert.deepEqual([waits?.suggestion, waits?.ofCopy], [true, "cvBack"]);
    const fails = Effect.andThen(bringBack(made), Effect.fail("no room"));
    assert.equal(await failure(folder, answerWith(run, number, fails)), "no room");
    assert.equal(await inStore(folder, waitingTailoring(id)), undefined);

    assert.equal(await atTime(folder, LATER, answerWith(run, number, bringBack(made))), id);
    assert.deepEqual((await inStore(folder, waitingTailoring(id)))?.patches, [CHANGES[1]]);
    const at = iso(LATER);
    assert.deepEqual(await lastEvents(folder, made, 2), [
      { kind: "approval", number: 1, asks: "cvBack", to: id, at },
      { kind: "approvalAnswer", number: 1, answer: "allowed", at },
    ]);
  }));
