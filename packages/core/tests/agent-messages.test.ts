// A message the agent of one application wrote for the agent of another, which the person sent on
// (ARCHITECTURE §3.6). It is never taken for the person's own words.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { NotAtWork, sendOn } from "../src/agent-messages.ts";
import { addApplication } from "../src/applications.ts";
import { answerSending, askApproval } from "../src/approvals.ts";
import { shownMessages } from "../src/attachments.ts";
import { attentionOf } from "../src/attention.ts";
import { deletedIn, deleteApplication } from "../src/delete.ts";
import { dueTurn } from "../src/fit.ts";
import { clearWords } from "../src/message-clear.ts";
import { rewindTo } from "../src/message-rewind.ts";
import { searchWords } from "../src/message-reads.ts";
import { isAgents, keepSteered, personsWordsInto, steeredInto } from "../src/message-steer.ts";
import {
  keepMessage,
  messagesOf,
  queuedMessages,
  startFromWords,
  takeMessages,
  toldMessages,
} from "../src/messages.ts";
import { recentWords } from "../src/recent-words.ts";
import { endRun, startRun } from "../src/runs.ts";
import { moveApplication } from "../src/tracking.ts";
import { atTime, failure, inStore, iso, lastEvents, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const OWN = "Keep it short.";
const NOTICE = "The notice period is two months now.";
const job = (company: string) => ({
  company,
  roleTitle: "Designer",
  location: null,
  sourceUrl: `https://jobs.example.com/${company}`,
  status: "in_progress" as const,
});

/** Two applications at work, the first with a run whose agent writes for the second. */
const two = async (folder: string) => {
  const from = await atTime(folder, NOW, addApplication(job("kestrel")));
  const to = await atTime(folder, NOW, addApplication(job("lumen")));
  const run = await atTime(folder, NOW, startRun(from, "codex"));
  return { from, to, run };
};

void test("a message sent on starts the turn that is due, and every reader is told whose words it holds", () =>
  inFolder(async (folder) => {
    const { from, to } = await two(folder);
    await atTime(folder, NOW, keepMessage(to, OWN));
    assert.equal(await atTime(folder, NOW + 1, sendOn({ from, to, text: NOTICE })), true);
    const told = await inStore(folder, toldMessages(to));
    assert.deepEqual(told, {
      messages: [OWN, NOTICE],
      newMessages: [OWN, NOTICE],
      sentOn: [{ message: 2, words: NOTICE }],
    });
    assert.deepEqual(await inStore(folder, messagesOf(to)), [
      { text: OWN, sentAt: iso(NOW) },
      { text: NOTICE, sentAt: iso(NOW + 1), by: from },
    ]);
    assert.deepEqual(
      (await inStore(folder, shownMessages(to))).map(({ text, by }) => [text, by]),
      [
        [OWN, undefined],
        [NOTICE, from],
      ],
    );
    assert.deepEqual(await inStore(folder, recentWords(to, false)), [
      { who: "user", text: OWN },
      { who: "otherAgent", text: NOTICE },
    ]);
  }));

void test("a message sent on into a run is no new word of the person's", () =>
  inFolder(async (folder) => {
    const { from, to } = await two(folder);
    const run = await atTime(folder, NOW, startRun(to, "codex"));
    await atTime(folder, NOW + 1, sendOn({ from, to, text: NOTICE }));
    await atTime(folder, NOW + 2, keepMessage(to, OWN));
    const [sent = 0, own = 0] = await inStore(folder, queuedMessages(to));
    const of = { message: sent, sentAt: iso(NOW + 1) };
    assert.equal(await inStore(folder, isAgents(of)), true);
    assert.equal(await inStore(folder, isAgents({ message: own, sentAt: iso(NOW + 2) })), false);
    const read = { ...of, text: NOTICE, run, said: 0, at: NOW + MINUTE };
    assert.equal(await inStore(folder, keepSteered(to, read)), true);
    assert.equal(await inStore(folder, steeredInto(run)), 1);
    assert.equal(await inStore(folder, personsWordsInto(run)), 0);
    const mine = { message: own, sentAt: iso(NOW + 2), text: OWN, run, said: 0, at: NOW + MINUTE };
    assert.equal(await inStore(folder, keepSteered(to, mine)), true);
    assert.equal(await inStore(folder, personsWordsInto(run)), 1);
  }));

void test("a search never looks for the words another agent wrote", () =>
  inFolder(async (folder) => {
    const { from } = await two(folder);
    const to = await atTime(folder, NOW, startFromWords("Lumen Press, designer"));
    const run = await atTime(folder, NOW, startRun(to, "codex"));
    await atTime(folder, NOW, endRun(run, "failed", { kind: "ended", reason: "noPage" }));
    assert.equal(await atTime(folder, NOW + MINUTE, clearWords(to)), true);
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, sendOn({ from, to, text: NOTICE })), false);
    const words = () => inStore(folder, searchWords(to));
    assert.deepEqual([await words(), await inStore(folder, dueTurn(to))], [undefined, "none"]);
    await atTime(folder, NOW + 3 * MINUTE, keepMessage(to, OWN));
    assert.deepEqual([await words(), await inStore(folder, dueTurn(to))], [OWN, "search"]);
  }));

void test("an application out of work, or gone, takes no message", () =>
  inFolder(async (folder) => {
    const { from, to } = await two(folder);
    await inStore(folder, moveApplication(to, "archived"));
    for (const id of [to, 99]) {
      const refused = await failure(folder, sendOn({ from, to: id, text: NOTICE }));
      assert.ok(refused instanceof NotAtWork);
    }
    assert.deepEqual(await inStore(folder, messagesOf(to)), []);
  }));

void test("a yes to a message is kept with the message, or neither is", () =>
  inFolder(async (folder) => {
    const { from, to, run } = await two(folder);
    const number = await atTime(folder, NOW, askApproval(run, { asks: "message", to }));
    assert.deepEqual(await inStore(folder, attentionOf(from)), {
      kind: "approval",
      key: `approval:${run}:1`,
      request: true,
      suggestion: true,
      toSend: true,
    });
    const send = sendOn({ from, to, text: NOTICE });
    const fails = Effect.andThen(send, Effect.fail("no room"));
    assert.equal(await failure(folder, answerSending(run, number, fails)), "no room");
    assert.deepEqual(await inStore(folder, messagesOf(to)), []);
    const at = iso(NOW);
    const asks = { kind: "approval", number: 1, asks: "message", to, at };
    assert.deepEqual(await lastEvents(folder, from, 1), [asks]);

    assert.equal(await atTime(folder, NOW, answerSending(run, number, send)), true);
    assert.equal((await inStore(folder, messagesOf(to))).length, 1);
    assert.deepEqual(await lastEvents(folder, from, 2), [
      asks,
      { kind: "approvalAnswer", number: 1, answer: "allowed", at },
    ]);
  }));

void test("a delete of either application tells the other one, and the words stay an agent's", () =>
  inFolder(async (folder) => {
    const { from, to, run } = await two(folder);
    const number = await inStore(folder, askApproval(run, { asks: "message", to }));
    await inStore(folder, answerSending(run, number, sendOn({ from, to, text: NOTICE })));
    const gone = (id: number) =>
      inStore(folder, deleteApplication(folder, id, deletedIn(join(folder, "deleted"), id)));
    const third = await inStore(folder, addApplication(job("harbor")));
    await inStore(folder, sendOn({ from: third, to: from, text: NOTICE }));
    assert.deepEqual(await gone(third), [from]);
    const [kept] = await inStore(folder, messagesOf(from));
    assert.equal(kept?.by, 0);
    assert.deepEqual(await gone(to), [from]);
  }));

void test("the person edits from their own message, and not from one another agent wrote", () =>
  inFolder(async (folder) => {
    const { from, to } = await two(folder);
    const own = await atTime(folder, NOW, keepMessage(to, OWN));
    const agents = await atTime(folder, NOW + 1, keepMessage(to, { text: NOTICE, by: from }));
    const run = await atTime(folder, NOW + 2, startRun(to, "codex"));
    await atTime(folder, NOW + 2, takeMessages(to));
    await atTime(folder, NOW + 3, endRun(run, "ended"));
    const rewinds = (message: number, at: number) =>
      atTime(folder, NOW + MINUTE, rewindTo(to, { message, sentAt: iso(at) }));
    assert.equal(await rewinds(agents, NOW + 1), false);
    assert.deepEqual((await inStore(folder, toldMessages(to))).messages, [OWN, NOTICE]);
    assert.equal(await rewinds(own, NOW), true);
    assert.deepEqual((await inStore(folder, toldMessages(to))).messages, []);
  }));
