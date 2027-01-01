// The person's /clear (docs/T3_FEATURES.md §3): no later turn is told what was said before it, and
// the feed, the answers, the confirmed site and the CV keep all they held.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, ApplicationNotFound } from "../src/applications.ts";
import {
  answerWithFiles,
  keepPictures,
  removeMessage,
  shownMessages,
  toldAfterSite,
} from "../src/attachments.ts";
import { dueTurn } from "../src/fit.ts";
import { noteHeld } from "../src/held-forms.ts";
import { buildHandoverBrief } from "../src/helpers.ts";
import { canClear, clearsOf, clearWords } from "../src/message-clear.ts";
import { searchWords } from "../src/message-reads.ts";
import { keepSteered } from "../src/message-steer.ts";
import {
  giveBackMessages,
  keepMessage,
  keepMessageStarts,
  messagesOf,
  queuedMessages,
  startFromWords,
  takeMessages,
  takeSearchWords,
  toldMessages,
} from "../src/messages.ts";
import { answerQuestion, askQuestion } from "../src/questions.ts";
import { addRunEvent, confirmedHosts, endRun, runsOf, startRun } from "../src/runs.ts";
import { approved, atTime, failure, HOST, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const LEAD = "Lead with the checkout work at Lumen Atlas.";
const SHORT = "Keep it short.";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JOB = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel/frontend",
  status: "in_progress" as const,
};

/** When the person cleared the words of `application`, the first first. */
const clearedAt = async (folder: string, application: number) =>
  (await inStore(folder, clearsOf(application))).map(({ at }) => at);

/** A turn at `at` that takes what is queued, and ends well. */
const turn = async (folder: string, application: number, at: number) => {
  const run = await atTime(folder, at, startRun(application, "codex"));
  await atTime(folder, at, takeMessages(application));
  await atTime(folder, at, endRun(run, "ended"));
  return run;
};

void test("a turn after the clear is told only what was said after it, and the feed keeps it all", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    await atTime(folder, NOW, keepMessage(application, LEAD));
    await turn(folder, application, NOW + MINUTE);
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, clearWords(application)), true);
    await atTime(folder, NOW + 3 * MINUTE, keepMessage(application, SHORT));
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [SHORT],
      newMessages: [SHORT],
    });
    assert.deepEqual(await clearedAt(folder, application), [iso(NOW + 2 * MINUTE)]);
    const shown = await inStore(folder, shownMessages(application));
    assert.deepEqual(
      shown.map(({ text }) => text),
      [LEAD, SHORT],
    );
  }));

void test("a message a stopped turn read is told to no turn once the person cleared it", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    await atTime(folder, NOW, keepMessage(application, LEAD));
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, takeMessages(application));
    // The turn is at work as the person clears, and it stops after.
    await atTime(folder, NOW + MINUTE, clearWords(application));
    await atTime(
      folder,
      NOW + 2 * MINUTE,
      endRun(run, "ended", { kind: "ended", reason: "stopped" }),
    );
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [],
      newMessages: [],
    });
  }));

void test("a queued message stands after the clear, so the next turn is told it", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    await atTime(folder, NOW, keepMessage(application, LEAD));
    await turn(folder, application, NOW);
    await atTime(folder, NOW + MINUTE, keepMessage(application, SHORT));
    await atTime(folder, NOW + 2 * MINUTE, clearWords(application));
    const next = await atTime(folder, NOW + 3 * MINUTE, startRun(application, "codex"));
    const told = { messages: [SHORT], newMessages: [SHORT] };
    assert.deepEqual(await atTime(folder, NOW + 3 * MINUTE, takeMessages(application)), told);
    // The agent never heard its task, so what it took is queued again, and cleared by nothing.
    await atTime(folder, NOW + 4 * MINUTE, clearWords(application));
    await atTime(folder, NOW + 4 * MINUTE, giveBackMessages(next));
    assert.deepEqual(await inStore(folder, toldMessages(application)), told);
  }));

/** An application with a turn at work that has read `LEAD`, and `SHORT` queued after it began. */
const reading = async (folder: string) => {
  const application = await atTime(folder, NOW, addApplication(JOB));
  await atTime(folder, NOW, keepMessage(application, LEAD));
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, takeMessages(application));
  const message = await atTime(folder, NOW + 1, keepMessage(application, SHORT));
  const of = { message, sentAt: iso(NOW + 1), text: SHORT, run, said: 0 };
  return { application, run, of };
};

/** The person's words of `application` that a later turn is told, and those a helper is. */
const later = async (folder: string, application: number) => {
  const { messages } = await inStore(folder, toldMessages(application));
  const { recentMessages } = await inStore(folder, buildHandoverBrief(application));
  const said = recentMessages.flatMap(({ who, text }) => (who === "user" ? [text] : []));
  assert.deepEqual(said, messages);
  return messages;
};

void test("a message sent into a turn stays from later turns when the agent got it before the clear and shows so after", () =>
  inFolder(async (folder) => {
    const { application, run, of } = await reading(folder);
    await atTime(folder, NOW + 2 * MINUTE, clearWords(application));
    // Antigravity says only as the prompt ends that it read words it got a minute before the clear.
    const got = { ...of, at: NOW + MINUTE };
    assert.equal(await atTime(folder, NOW + 3 * MINUTE, keepSteered(application, got)), true);
    assert.deepEqual(await later(folder, application), []);
    assert.equal(await inStore(folder, canClear(application)), false);
    await atTime(folder, NOW + 4 * MINUTE, endRun(run, "ended"));
    assert.deepEqual(await later(folder, application), []);
  }));

void test("a message sent into a turn after the clear is told to later turns", () =>
  inFolder(async (folder) => {
    const { application, of } = await reading(folder);
    await atTime(folder, NOW + 2 * MINUTE, clearWords(application));
    assert.equal(
      await inStore(folder, keepSteered(application, { ...of, at: NOW + 3 * MINUTE })),
      true,
    );
    assert.deepEqual(await inStore(folder, queuedMessages(application)), []);
    assert.deepEqual(await later(folder, application), [SHORT]);
  }));

void test("a turn that began before the clear hears the message it takes after it, and no later turn does", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW, keepMessage(application, LEAD));
    await turn(folder, application, NOW);
    await atTime(folder, NOW, keepPictures(folder, application, SHORT, file("garden.png")));
    const run = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 2 * MINUTE, clearWords(application));
    const told = await atTime(folder, NOW + 3 * MINUTE, toldAfterSite(folder, application));
    assert.deepEqual([told.messages, told.newMessages], [[SHORT], [SHORT]]);
    assert.deepEqual(
      told.pictures.map(({ name }) => name),
      ["garden.png"],
    );
    assert.deepEqual(await later(folder, application), []);
    // Its agent never heard the task, so the message waits again and stands after the line.
    await atTime(folder, NOW + 4 * MINUTE, giveBackMessages(run));
    assert.deepEqual(await later(folder, application), [SHORT]);
    await atTime(folder, NOW + 4 * MINUTE, endRun(run, "failed"));
    await turn(folder, application, NOW + 5 * MINUTE);
    assert.deepEqual(await later(folder, application), [SHORT]);
    await atTime(folder, NOW + 6 * MINUTE, startRun(application, "codex"));
    const after = await atTime(folder, NOW + 6 * MINUTE, toldAfterSite(folder, application));
    assert.deepEqual(
      after.pictures.map(({ name }) => name),
      ["garden.png"],
    );
  }));

void test("a message sent after the clear, which a turn still starting takes, is told to later turns", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    await atTime(folder, NOW, keepMessage(application, LEAD));
    await turn(folder, application, NOW);
    const run = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 2 * MINUTE, clearWords(application));
    await atTime(folder, NOW + 3 * MINUTE, keepMessage(application, SHORT));
    const told = await atTime(folder, NOW + 4 * MINUTE, takeMessages(application));
    assert.deepEqual(told.messages, [SHORT]);
    await atTime(folder, NOW + 5 * MINUTE, endRun(run, "ended"));
    assert.deepEqual(await later(folder, application), [SHORT]);
  }));

/** What `who` said about `application`, as a helper's brief gives it. */
const briefed = async (folder: string, application: number, who: "agent" | "user") => {
  const { recentMessages } = await inStore(folder, buildHandoverBrief(application));
  return recentMessages.flatMap((said) => (said.who === who ? [said.text] : []));
};
const says = (text: string) => ({ kind: "agent" as const, text });

void test("a clock set back before the clear keeps what the agent said from no helper, and later words reach it", () =>
  inFolder(async (folder) => {
    const { application, run } = await reading(folder);
    await atTime(folder, NOW + 60 * MINUTE, addRunEvent(run, says("I led with it.")));
    await atTime(folder, NOW + MINUTE, clearWords(application));
    assert.deepEqual(await briefed(folder, application, "agent"), []);
    assert.equal(await inStore(folder, canClear(application)), false);
    await atTime(folder, NOW + 2 * MINUTE, addRunEvent(run, says("Shorter now.")));
    await atTime(folder, NOW + 3 * MINUTE, endRun(run, "ended"));
    const next = await atTime(folder, NOW + 4 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 4 * MINUTE, addRunEvent(next, says("Done.")));
    assert.deepEqual(await briefed(folder, application, "agent"), ["Shorter now.", "Done."]);
  }));

void test("a clock set back after the clear clears nothing said since", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    await atTime(folder, NOW, keepMessage(application, LEAD));
    await turn(folder, application, NOW);
    await atTime(folder, NOW + 60 * MINUTE, clearWords(application));
    await atTime(folder, NOW + MINUTE, keepMessage(application, SHORT));
    await turn(folder, application, NOW + MINUTE);
    assert.deepEqual(await later(folder, application), [SHORT]);
  }));

void test("there is something to clear once words were read or the agent wrote, and not twice", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    const can = () => inStore(folder, canClear(application));
    assert.equal(await can(), false);
    assert.equal(await atTime(folder, NOW, clearWords(application)), false);
    assert.deepEqual(await clearedAt(folder, application), []);
    // A queued message is not said yet.
    await atTime(folder, NOW, keepMessage(application, LEAD));
    assert.equal(await can(), false);
    await turn(folder, application, NOW);
    assert.equal(await can(), true);
    assert.equal(await atTime(folder, NOW + MINUTE, clearWords(application)), true);
    assert.equal(await can(), false);
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, clearWords(application)), false);
    assert.deepEqual(await clearedAt(folder, application), [iso(NOW + MINUTE)]);
    // Words of the agent's alone are something said too.
    const run = await atTime(folder, NOW + 3 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 3 * MINUTE, addRunEvent(run, { kind: "agent", text: "Done." }));
    assert.equal(await can(), true);
    assert.equal(await atTime(folder, NOW + 4 * MINUTE, clearWords(application)), true);
    assert.deepEqual(await clearedAt(folder, application), [
      iso(NOW + MINUTE),
      iso(NOW + 4 * MINUTE),
    ]);
  }));

void test("a clear stays with its application, and one that does not exist has none", () =>
  inFolder(async (folder) => {
    const first = await atTime(folder, NOW, addApplication(JOB));
    const second = await atTime(folder, NOW, addApplication(JOB));
    for (const application of [first, second]) {
      await atTime(folder, NOW, keepMessage(application, LEAD));
      await turn(folder, application, NOW);
    }
    await atTime(folder, NOW + MINUTE, clearWords(first));
    assert.deepEqual((await inStore(folder, toldMessages(second))).messages, [LEAD]);
    assert.deepEqual(await clearedAt(folder, second), []);
    assert.deepEqual(await failure(folder, clearWords(7)), new ApplicationNotFound({ id: 7 }));
  }));

const file = (name: string) => [{ name, bytes: PNG }];

void test("the files of a cleared message go to no later turn, and those of an answer still do", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW, keepPictures(folder, application, LEAD, file("before.png")));
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, takeMessages(application));
    const number = await atTime(folder, NOW, askQuestion(run, { question: "Which garden?" }));
    const words = { number, text: "The one in the picture.", save: false };
    await atTime(folder, NOW, answerWithFiles(folder, application, words, file("garden.png")));
    await atTime(folder, NOW, endRun(run, "ended"));
    await atTime(folder, NOW + MINUTE, clearWords(application));
    await atTime(folder, NOW + 2 * MINUTE, keepPictures(folder, application, SHORT, file("a.png")));
    await atTime(folder, NOW + 3 * MINUTE, startRun(application, "codex"));
    const told = await atTime(folder, NOW + 3 * MINUTE, toldAfterSite(folder, application));
    assert.deepEqual(
      told.pictures.map(({ name }) => name),
      ["a.png", "garden.png"],
    );
    assert.deepEqual(told.messages, [SHORT]);
  }));

void test("what the person confirmed, answered and approved outlives the clear, and so does a held form", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW, keepMessage(application, LEAD));
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, takeMessages(application));
    const number = await atTime(folder, NOW, askQuestion(run, { question: "Earliest start?" }));
    await atTime(
      folder,
      NOW,
      answerQuestion(application, { number, text: "Next month", save: false }),
    );
    await atTime(folder, NOW, askQuestion(run, { question: "Need relocation?" }));
    await atTime(folder, NOW, addRunEvent(run, { kind: "agent", text: "I led with it." }));
    await atTime(folder, NOW, endRun(run, "ended"));
    await atTime(folder, NOW, noteHeld(application, { form: "4f0c", site: HOST }));
    const before = await inStore(folder, buildHandoverBrief(application));
    const events = await inStore(folder, runsOf(application));
    assert.deepEqual(
      before.recentMessages.map(({ text }) => text),
      [LEAD, "Its careers page.", "I led with it."],
    );
    await atTime(folder, NOW + MINUTE, clearWords(application));
    await atTime(folder, NOW + 2 * MINUTE, keepMessage(application, SHORT));
    assert.deepEqual(await inStore(folder, buildHandoverBrief(application)), {
      ...before,
      recentMessages: [{ who: "user", text: SHORT }],
    });
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), [HOST]);
    assert.deepEqual(await inStore(folder, runsOf(application)), events);
  }));

const NAMED = "Kestrel Maps, frontend";
const AGAIN = "Birch Mill, support engineer";
/** An application started from words, whose search began at `NOW`. */
const searching = async (folder: string) => {
  const application = await atTime(folder, NOW, startFromWords(NAMED));
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  return { application, run };
};

void test("a search has no words once they are cleared, and none is due until the person writes again", () =>
  inFolder(async (folder) => {
    const { application, run } = await searching(folder);
    await atTime(folder, NOW, endRun(run, "failed", { kind: "ended", reason: "noPage" }));
    const words = () => inStore(folder, searchWords(application));
    const due = () => inStore(folder, dueTurn(application));
    // A later message is for the first turn while the search has its own words.
    await atTime(folder, NOW, keepMessage(application, SHORT));
    assert.deepEqual([await words(), await due()], [NAMED, "search"]);
    const [queued] = await inStore(folder, queuedMessages(application));
    const { message, sentAt } = { message: queued ?? 0, sentAt: iso(NOW) };
    await inStore(folder, removeMessage(folder, application, { message, sentAt }));
    assert.equal(await atTime(folder, NOW + MINUTE, clearWords(application)), true);
    assert.deepEqual([await words(), await due()], [undefined, "none"]);
    // The person's Try again starts it, as for any search that ran once.
    assert.equal(
      await atTime(folder, NOW + 2 * MINUTE, keepMessageStarts(application, AGAIN)),
      false,
    );
    assert.deepEqual([await words(), await due()], [AGAIN, "search"]);
    await atTime(folder, NOW + 3 * MINUTE, keepMessage(application, "The remote one."));
    // A search is told only the words it starts from (owner-answers.md, 2026-12-08).
    assert.equal(await words(), AGAIN);
    // The feed keeps what was cleared.
    const shown = await inStore(folder, messagesOf(application));
    assert.equal(shown[0]?.text, NAMED);
  }));

void test("a search that began before the clear keeps its words, and the next one does not get them", () =>
  inFolder(async (folder) => {
    const { application, run } = await searching(folder);
    await atTime(folder, NOW + MINUTE, clearWords(application));
    assert.equal(await inStore(folder, searchWords(application, run)), NAMED);
    assert.equal(await inStore(folder, searchWords(application)), undefined);
    const next = await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    assert.equal(await inStore(folder, searchWords(application, next)), undefined);
  }));

void test("a message queued before the clear is never told to a search", () =>
  inFolder(async (folder) => {
    const { application, run } = await searching(folder);
    await atTime(folder, NOW, keepMessage(application, SHORT));
    await atTime(folder, NOW, endRun(run, "failed", { kind: "ended", reason: "noPage" }));
    await atTime(folder, NOW + MINUTE, clearWords(application));
    const words = () => inStore(folder, searchWords(application));
    assert.equal(await words(), undefined);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await atTime(folder, NOW + 2 * MINUTE, keepMessage(application, AGAIN));
    assert.equal(await words(), AGAIN);
    // It still waits for the turn that reads the posting.
    const told = await inStore(folder, toldMessages(application));
    assert.deepEqual(told.newMessages, [SHORT, AGAIN]);
  }));

void test("a search reads the words it is told, so the person can clear them again", () =>
  inFolder(async (folder) => {
    const { application, run } = await searching(folder);
    assert.equal(await inStore(folder, takeSearchWords(application, run)), NAMED);
    await atTime(folder, NOW, endRun(run, "failed", { kind: "ended", reason: "noPage" }));
    await atTime(folder, NOW + MINUTE, clearWords(application));
    await atTime(folder, NOW + 2 * MINUTE, keepMessage(application, AGAIN));
    await atTime(folder, NOW + 3 * MINUTE, keepMessage(application, SHORT));
    const next = await atTime(folder, NOW + 4 * MINUTE, startRun(application, "codex"));
    // Cleared as the search began, its words are still the search's own, and no later one's.
    assert.equal(await inStore(folder, takeSearchWords(application, next)), AGAIN);
    assert.equal(await inStore(folder, takeSearchWords(application, next)), AGAIN);
    assert.equal((await inStore(folder, queuedMessages(application))).length, 1);
    await atTime(folder, NOW + 5 * MINUTE, endRun(next, "failed"));
    assert.equal(await inStore(folder, searchWords(application)), AGAIN);
    assert.equal(await atTime(folder, NOW + 6 * MINUTE, clearWords(application)), true);
    assert.equal(await inStore(folder, searchWords(application)), undefined);
    assert.deepEqual(await later(folder, application), [SHORT]);
  }));

void test("words cleared as their search was starting are cleared as it reads them", () =>
  inFolder(async (folder) => {
    const { application, run } = await searching(folder);
    await atTime(folder, NOW, endRun(run, "failed", { kind: "ended", reason: "noPage" }));
    await atTime(folder, NOW + MINUTE, clearWords(application));
    await atTime(folder, NOW + 2 * MINUTE, keepMessage(application, AGAIN));
    const next = await atTime(folder, NOW + 3 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 3 * MINUTE, addRunEvent(next, says("Looking.")));
    await atTime(folder, NOW + 4 * MINUTE, clearWords(application));
    assert.equal(await inStore(folder, takeSearchWords(application, next)), AGAIN);
    assert.deepEqual(await later(folder, application), []);
  }));

void test("a search reads what the person sends in the same moment they cleared the words", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, startFromWords(LEAD));
    assert.equal(await atTime(folder, NOW, clearWords(application)), true);
    await atTime(folder, NOW, keepMessage(application, SHORT));
    await atTime(folder, NOW, keepMessage(application, LEAD));
    assert.equal(await inStore(folder, searchWords(application)), SHORT);
    assert.equal(await inStore(folder, dueTurn(application)), "search");
  }));
