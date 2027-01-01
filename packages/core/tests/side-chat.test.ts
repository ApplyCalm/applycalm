// The side chat of an application (ARCHITECTURE §3.7). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { addApplication, ApplicationNotFound } from "../src/applications.ts";
import { helpersOf } from "../src/helpers.ts";
import { messagesOf } from "../src/messages.ts";
import type { AgentUsed } from "../src/run-events.ts";
import { runsOf } from "../src/runs.ts";
import {
  askInSideChat,
  clearSideChat,
  endSideQuestion,
  endSideQuestions,
  SideChatBusy,
  sideChatOf,
  toldOnSite,
  workingSideQuestions,
} from "../src/side-chat.ts";
import { atTime, failure, iso, KESTREL, MINUTE, NOW } from "./fit-job.ts";
import { inFolder } from "./folder.ts";

const CODEX: AgentUsed = {
  account: null,
  accountName: null,
  model: "gpt-5.5",
  effort: null,
  serviceTier: null,
};
const PAY = { question: "Does the posting name the pay?", agent: CODEX };
const OPEN = { agent: CODEX, endedAt: null, why: null, answer: null, onSite: false };

void test("a question is kept in its side chat alone, and then the answer to it", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    const other = await atTime(folder, NOW, addApplication(KESTREL));
    const id = await atTime(folder, NOW, askInSideChat(application, PAY));
    const asked = { id, question: PAY.question, askedAt: iso(NOW) };
    assert.deepEqual(await atTime(folder, NOW, sideChatOf(application)), [
      { ...asked, ...OPEN, state: "working" },
    ]);
    const answer = "Yes, €60,000 to €72,000 a year.";
    await atTime(folder, NOW + MINUTE, endSideQuestion(id, { state: "answered", answer }));
    assert.deepEqual(await atTime(folder, NOW, sideChatOf(application)), [
      { ...asked, ...OPEN, state: "answered", answer, endedAt: iso(NOW + MINUTE) },
    ]);
    // Nothing of it is a message, a run or a helper of the application, nor of another one.
    for (const read of [messagesOf(application), runsOf(application), helpersOf(application)])
      assert.deepEqual(await atTime<readonly unknown[], unknown>(folder, NOW, read), []);
    assert.deepEqual(await atTime(folder, NOW, sideChatOf(other)), []);
  }));

void test("a question that is over keeps the end it had first", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    const id = await atTime(folder, NOW, askInSideChat(application, PAY));
    await atTime(folder, NOW, endSideQuestion(id, { state: "failed", why: "outOfTime" }));
    await atTime(
      folder,
      NOW + MINUTE,
      endSideQuestion(id, { state: "answered", answer: "Too late" }),
    );
    assert.deepEqual(await atTime(folder, NOW, sideChatOf(application)), [
      {
        ...OPEN,
        id,
        question: PAY.question,
        askedAt: iso(NOW),
        state: "failed",
        why: "outOfTime",
        endedAt: iso(NOW),
      },
    ]);
  }));

void test("a question keeps that its agent was told what only a confirmed site gives", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    const id = await atTime(folder, NOW, askInSideChat(application, PAY));
    await atTime(folder, NOW, toldOnSite(id));
    await atTime(folder, NOW, endSideQuestion(id, { state: "failed", why: "siteTakenBack" }));
    const [kept] = await atTime(folder, NOW, sideChatOf(application));
    assert.deepEqual([kept?.onSite, kept?.why], [true, "siteTakenBack"]);
  }));

void test("one question waits for its answer at a time, in each application", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    const other = await atTime(folder, NOW, addApplication(KESTREL));
    const id = await atTime(folder, NOW, askInSideChat(application, PAY));
    const busy = await failure(folder, askInSideChat(application, PAY));
    assert.ok(busy instanceof SideChatBusy);
    await atTime(folder, NOW, askInSideChat(other, PAY));
    await atTime(folder, NOW, endSideQuestion(id, { state: "stopped" }));
    await atTime(folder, NOW, askInSideChat(application, PAY));
    const states = (await atTime(folder, NOW, sideChatOf(application))).map(({ state }) => state);
    assert.deepEqual(states, ["stopped", "working"]);
  }));

void test("an application that is not there has no side chat to ask in", () =>
  inFolder(async (folder) => {
    const missing = await failure(folder, askInSideChat(41, PAY));
    assert.ok(missing instanceof ApplicationNotFound);
  }));

void test("a deleted side chat is gone, and a late end or a new question brings none of it back", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    const other = await atTime(folder, NOW, addApplication(KESTREL));
    await atTime(folder, NOW, askInSideChat(other, PAY));
    const id = await atTime(folder, NOW, askInSideChat(application, PAY));
    await atTime(folder, NOW, clearSideChat(application));
    assert.deepEqual(await atTime(folder, NOW, sideChatOf(application)), []);
    assert.equal((await atTime(folder, NOW, sideChatOf(other))).length, 1);
    await atTime(folder, NOW, endSideQuestion(id, { state: "answered", answer: "Late" }));
    assert.deepEqual(await atTime(folder, NOW, sideChatOf(application)), []);
    // A late end names its question by its id, which no later question may take.
    const later = await atTime(folder, NOW, askInSideChat(application, PAY));
    assert.ok(later > id);
    const before = await atTime(folder, NOW, sideChatOf(application));
    assert.equal(before.length, 1);
    await atTime(folder, NOW, endSideQuestion(id, { state: "answered", answer: "Late" }));
    assert.deepEqual(await atTime(folder, NOW, sideChatOf(application)), before);
  }));

void test("the start of the app ends each question the app closed on, and no other", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    const first = await atTime(folder, NOW, askInSideChat(application, PAY));
    await atTime(folder, NOW, endSideQuestion(first, { state: "answered", answer: "Yes." }));
    await atTime(folder, NOW, askInSideChat(application, PAY));
    const second = await atTime(folder, NOW, workingSideQuestions(application));
    assert.deepEqual(second, [first + 1]);
    assert.deepEqual(await atTime(folder, NOW, workingSideQuestions()), second);
    assert.deepEqual(await atTime(folder, NOW, workingSideQuestions(application + 1)), []);
    await atTime(folder, NOW + MINUTE, endSideQuestions);
    const kept = await atTime(
      folder,
      NOW,
      Effect.map(sideChatOf(application), (questions) =>
        questions.map(({ state, endedAt }) => ({ state, endedAt })),
      ),
    );
    assert.deepEqual(kept, [
      { state: "answered", endedAt: iso(NOW) },
      { state: "appClosed", endedAt: iso(NOW + MINUTE) },
    ]);
  }));
