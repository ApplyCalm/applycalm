// A no to what an agent suggests holds in the later turns of its application too, until the person
// writes to it again (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "../src/applications.ts";
import { type AskedBefore, noBefore } from "../src/approval-no.ts";
import { answerApproval, askApproval, endTurn } from "../src/approvals.ts";
import { keepSteered } from "../src/message-steer.ts";
import { clearWords } from "../src/message-clear.ts";
import { keepMessage, takeMessages } from "../src/messages.ts";
import type { ApprovalAnswer } from "../src/run-events.ts";
import { endRun, startRun } from "../src/runs.ts";
import { atTime, inStore, iso, KESTREL, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const TO = 7;
const forSeven = ({ asks, to }: AskedBefore) => asks === "message" && to === TO;

/** A turn from `at` whose card about the message for `to` ends as `answer` a minute later. */
async function turn(
  folder: string,
  application: number,
  { at, answer, to = TO }: { at: number; answer?: ApprovalAnswer; to?: number },
) {
  const run = await atTime(folder, at, startRun(application, "codex"));
  await atTime(folder, at, takeMessages(application));
  const number = await atTime(folder, at, askApproval(run, { asks: "message", to }));
  if (answer !== undefined) await atTime(folder, at + MINUTE, answerApproval(run, number, answer));
  await atTime(folder, at + 2 * MINUTE, endTurn(run, "ended"));
  return run;
}

/** What holds in the next turn, which starts at `at` and reads what is queued. */
async function next(folder: string, application: number, at: number) {
  const run = await atTime(folder, at, startRun(application, "codex"));
  await atTime(folder, at, takeMessages(application));
  const holds = await inStore(folder, noBefore(run, forSeven));
  await atTime(folder, at, endRun(run, "ended"));
  return holds;
}

const added = (folder: string) => atTime(folder, NOW, addApplication(KESTREL));

void test("a no holds in the next turns, and so does a card that ended with no answer", () =>
  inFolder(async (folder) => {
    const application = await added(folder);
    assert.equal(await next(folder, application, NOW), undefined);
    await turn(folder, application, { at: NOW, answer: "refused" });
    for (const at of [10, 20])
      assert.equal(await next(folder, application, NOW + at * MINUTE), "refused");
    const other = await added(folder);
    assert.equal(await next(folder, other, NOW + 30 * MINUTE), undefined, "of its own runs alone");
    await turn(folder, other, { at: NOW + 40 * MINUTE });
    assert.equal(await next(folder, other, NOW + 50 * MINUTE), "unanswered");
  }));

void test("a card about something else, or a later yes, leaves no such no", () =>
  inFolder(async (folder) => {
    const application = await added(folder);
    await turn(folder, application, { at: NOW, answer: "refused", to: 8 });
    assert.equal(await next(folder, application, NOW + 5 * MINUTE), undefined);
    await turn(folder, application, { at: NOW + 10 * MINUTE, answer: "refused" });
    await turn(folder, application, { at: NOW + 20 * MINUTE, answer: "allowed" });
    assert.equal(await next(folder, application, NOW + 30 * MINUTE), undefined);
    await turn(folder, application, { at: NOW + 40 * MINUTE, answer: "refused" });
    // The person said yes there, so nothing they refused holds it back.
    await turn(folder, application, { at: NOW + 50 * MINUTE, answer: "overtaken" });
    assert.equal(await next(folder, application, NOW + 60 * MINUTE), undefined);
  }));

void test("the person's next message ends it, and one of another agent or from before does not", () =>
  inFolder(async (folder) => {
    const application = await added(folder);
    await atTime(folder, NOW - MINUTE, keepMessage(application, "Keep it short."));
    await turn(folder, application, { at: NOW, answer: "refused" });
    const bySeven = keepMessage(application, { text: "From the other agent.", by: TO });
    await atTime(folder, NOW + 5 * MINUTE, bySeven);
    assert.equal(await next(folder, application, NOW + 10 * MINUTE), "refused");
    const run = await atTime(folder, NOW + 15 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 16 * MINUTE, keepMessage(application, "Tell it after all."));
    assert.equal(
      await inStore(folder, noBefore(run, forSeven)),
      "refused",
      "its agent has not read the message",
    );
    await atTime(folder, NOW + 17 * MINUTE, endRun(run, "ended"));
    assert.equal(await next(folder, application, NOW + 20 * MINUTE), undefined);
    assert.equal(await next(folder, application, NOW + 30 * MINUTE), undefined);
  }));

void test("a message sent while the card was open answers one that ended with no answer", () =>
  inFolder(async (folder) => {
    for (const [answer, holds] of [
      ["unanswered", undefined],
      ["refused", "refused"],
    ] as const) {
      const application = await added(folder);
      const run = await atTime(folder, NOW, startRun(application, "codex"));
      const number = await atTime(folder, NOW, askApproval(run, { asks: "message", to: TO }));
      await atTime(folder, NOW + MINUTE, keepMessage(application, "Yes, tell it."));
      await atTime(folder, NOW + 2 * MINUTE, answerApproval(run, number, answer));
      await atTime(folder, NOW + 3 * MINUTE, endRun(run, "ended"));
      assert.equal(await next(folder, application, NOW + 5 * MINUTE), holds, answer);
    }
  }));

void test("words sent into the turn after the no end it, until a clear takes them", () =>
  inFolder(async (folder) => {
    const application = await added(folder);
    const text = "Ask me about it again.";
    const message = await atTime(folder, NOW - MINUTE, keepMessage(application, text));
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    const number = await atTime(folder, NOW, askApproval(run, { asks: "message", to: TO }));
    await atTime(folder, NOW + MINUTE, answerApproval(run, number, "refused"));
    const of = { message, sentAt: iso(NOW - MINUTE), text, run, said: 0, at: NOW + 2 * MINUTE };
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, keepSteered(application, of)), true);
    await atTime(folder, NOW + 3 * MINUTE, endRun(run, "ended"));
    assert.equal(await next(folder, application, NOW + 5 * MINUTE), undefined);
    await atTime(folder, NOW + 6 * MINUTE, clearWords(application));
    assert.equal(await next(folder, application, NOW + 7 * MINUTE), "refused");
  }));
