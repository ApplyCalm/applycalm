// The person's "Edit from here" (docs/T3_FEATURES.md §3): no later turn is told the message or what
// was said after it, and the feed, the answers, the confirmed site and the CV keep all they held.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "../src/applications.ts";
import { PictureRefused, keepPictures, shownMessages, toldAfterSite } from "../src/attachments.ts";
import { dueTurn } from "../src/fit.ts";
import { buildHandoverBrief } from "../src/helpers.ts";
import { agentWords, canClear, clearsOf, clearWords } from "../src/message-clear.ts";
import { rewindTo } from "../src/message-rewind.ts";
import { searchWords } from "../src/message-reads.ts";
import { keepSteered } from "../src/message-steer.ts";
import {
  keepMessage,
  queuedMessages,
  startFromWords,
  takeMessages,
  takeSearchWords,
  toldMessages,
} from "../src/messages.ts";
import { PICTURES_MAX } from "../src/picture-kind.ts";
import { keepPostingAnswer } from "../src/postings.ts";
import { answerQuestion, askQuestion } from "../src/questions.ts";
import {
  addRunEvent,
  askSite,
  confirmedHosts,
  endRun,
  proposeRoute,
  runsOf,
  startRun,
} from "../src/runs.ts";
import { moveApplication } from "../src/tracking.ts";
import { approved as approvedCv, atTime, HOST, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { failure } from "./test-store.ts";
import { HOST as FORM_HOST, ON_SITE } from "./fit-job.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const LEAD = "Lead with the checkout work at Lumen Atlas.";
const SHORT = "Keep it short.";
const LISBON = "I can start in Lisbon in May.";
const JUNE = "I can start in Lisbon in June.";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JOB = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel/frontend",
  status: "in_progress" as const,
};

/** An application whose tailored CV is approved, with no turn at work. */
const approved = async (folder: string) => {
  const application = await approvedCv(folder);
  for (const { id } of await inStore(folder, runsOf(application)))
    await atTime(folder, NOW, endRun(id, "ended"));
  return application;
};

/** A message sent at `at`, by the name the page gives it. */
const sent = async (folder: string, application: number, text: string, at: number) => {
  const message = await atTime(folder, at, keepMessage(application, text));
  return { message, sentAt: iso(at), text };
};

/** A turn at `at` that takes what is queued, says `words` a second apart, and ends well. */
const turn = async (folder: string, application: number, at: number, ...words: string[]) => {
  const run = await atTime(folder, at, startRun(application, "codex"));
  await atTime(folder, at, takeMessages(application));
  for (const [index, text] of words.entries())
    await atTime(folder, at + (index + 1) * 1000, addRunEvent(run, { kind: "agent", text }));
  await atTime(folder, at + MINUTE, endRun(run, "ended"));
  return run;
};

const told = async (folder: string, application: number) =>
  (await inStore(folder, toldMessages(application))).messages;
const said = async (folder: string, application: number) =>
  (await inStore(folder, agentWords(application))).map(({ text }) => text);

/** Three turns, each with a message and the agent's word on it. */
const threeTurns = async (folder: string) => {
  const application = await atTime(folder, NOW, addApplication(JOB));
  const lead = await sent(folder, application, LEAD, NOW);
  await turn(folder, application, NOW + 10 * MINUTE, "One.");
  const short = await sent(folder, application, SHORT, NOW + 20 * MINUTE);
  await turn(folder, application, NOW + 30 * MINUTE, "Two.");
  const lisbon = await sent(folder, application, LISBON, NOW + 40 * MINUTE);
  await turn(folder, application, NOW + 50 * MINUTE, "Three.");
  return { application, lead, short, lisbon };
};

void test("no later turn or helper is told the message or what came after it, and the feed keeps both", () =>
  inFolder(async (folder) => {
    const { application, short } = await threeTurns(folder);
    const at = NOW + 60 * MINUTE;
    assert.equal(await atTime(folder, at, rewindTo(application, short)), true);
    assert.deepEqual(await told(folder, application), [LEAD]);
    assert.deepEqual(await said(folder, application), ["One."]);
    const { recentMessages } = await inStore(folder, buildHandoverBrief(application));
    assert.deepEqual(
      recentMessages.map(({ text }) => text),
      [LEAD, "One."],
    );
    // The person sends the message changed, and only it is new.
    await sent(folder, application, JUNE, at + MINUTE);
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [LEAD, JUNE],
      newMessages: [JUNE],
    });
    const shown = await inStore(folder, shownMessages(application));
    assert.deepEqual(
      shown.map(({ text, clear }) => [text, clear]),
      [
        [LEAD, undefined],
        [SHORT, 1],
        [LISBON, 1],
        [JUNE, undefined],
      ],
    );
    const [run] = await inStore(folder, runsOf(application));
    assert.deepEqual(await inStore(folder, clearsOf(application)), [
      {
        id: 1,
        at: iso(at),
        run: (run?.id ?? 0) + 2,
        words: 1,
        from: { run: (run?.id ?? 0) + 1, words: 0 },
      },
    ]);
  }));

void test("a message sent into a turn keeps the words the agent had said before it", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    await sent(folder, application, LEAD, NOW);
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, takeMessages(application));
    await atTime(folder, NOW + 1000, addRunEvent(run, { kind: "agent", text: "Before." }));
    const short = await sent(folder, application, SHORT, NOW + 2000);
    await atTime(
      folder,
      NOW + 3000,
      keepSteered(application, { ...short, run, said: 0, at: NOW + 3000 }),
    );
    await atTime(folder, NOW + 4000, addRunEvent(run, { kind: "agent", text: "After." }));
    await atTime(folder, NOW + MINUTE, endRun(run, "ended"));
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, rewindTo(application, short)), true);
    assert.deepEqual(await told(folder, application), [LEAD]);
    assert.deepEqual(await said(folder, application), ["Before."]);
  }));

/** A turn whose agent says each of `words`, with `SHORT` read after the first, at the times given. */
const steered = async (
  folder: string,
  at: { said: number[]; read: number; kept?: number; held?: number },
) => {
  const application = await atTime(folder, NOW, addApplication(JOB));
  await sent(folder, application, LEAD, NOW);
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, takeMessages(application));
  const short = await sent(folder, application, SHORT, NOW);
  const say = async (from: number, to?: number) => {
    for (const [index, when] of at.said.slice(from, to).entries()) {
      const text = `Word ${from + index + 1}.`;
      await atTime(folder, NOW + when, addRunEvent(run, { kind: "agent", text }));
    }
  };
  // An agent can show late that it read the message, after more of its words.
  const kept = at.kept ?? 1;
  await say(0, kept);
  const read = { ...short, run, said: at.held ?? 0, at: NOW + at.read };
  await atTime(folder, NOW + (at.said[kept - 1] ?? 0), keepSteered(application, read));
  await say(kept);
  await atTime(folder, NOW + MINUTE, endRun(run, "ended"));
  return { application, short };
};

void test("a reply of the moment a message was read counts as said after it", () =>
  inFolder(async (folder) => {
    const at = { said: [1000, 3000, 4000], read: 3000, kept: 2 };
    const { application, short } = await steered(folder, at);
    await atTime(folder, NOW + 2 * MINUTE, rewindTo(application, short));
    assert.deepEqual(await said(folder, application), ["Word 1."]);
    const { recentMessages } = await inStore(folder, buildHandoverBrief(application));
    assert.deepEqual(
      recentMessages.map(({ text }) => text),
      [LEAD, "Word 1."],
    );
  }));

void test("a clock set back in a turn brings back no reply said after the message", () =>
  inFolder(async (folder) => {
    const { application, short } = await steered(folder, { said: [1000, 1500, 1600], read: 3000 });
    await atTime(folder, NOW + 2 * MINUTE, rewindTo(application, short));
    assert.deepEqual(await said(folder, application), ["Word 1."]);
  }));

void test("a clock set back before the agent shows late that it read the message brings none back", () =>
  inFolder(async (folder) => {
    const at = { said: [1000, 500, 600], read: 3000, kept: 3 };
    const { application, short } = await steered(folder, at);
    await atTime(folder, NOW + 2 * MINUTE, rewindTo(application, short));
    assert.deepEqual(await said(folder, application), ["Word 1."]);
  }));

void test("a message read into the turn later goes too, whatever the clock said", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    await sent(folder, application, LEAD, NOW);
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, takeMessages(application));
    // The person sent the second one into the turn first.
    const lisbon = await sent(folder, application, LISBON, NOW + 1000);
    const short = await sent(folder, application, SHORT, NOW + 2000);
    await atTime(folder, NOW, keepSteered(application, { ...short, run, said: 0, at: NOW + 9000 }));
    await atTime(
      folder,
      NOW,
      keepSteered(application, { ...lisbon, run, said: 0, at: NOW + 5000 }),
    );
    await atTime(folder, NOW + MINUTE, endRun(run, "ended"));
    await atTime(folder, NOW + 2 * MINUTE, rewindTo(application, short));
    assert.deepEqual(await told(folder, application), [LEAD]);
  }));

/**
 * A turn whose agent shows first that it read `SHORT`, after both its words, and then that it had
 * read `LISBON` after the first of them, as one does whose answer to the second message ends first.
 */
const crossed = async (folder: string) => {
  const application = await atTime(folder, NOW, addApplication(JOB));
  await sent(folder, application, LEAD, NOW);
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, takeMessages(application));
  const lisbon = await sent(folder, application, LISBON, NOW + 1000);
  const short = await sent(folder, application, SHORT, NOW + 2000);
  for (const [text, at] of [["One.", 3000] as const, ["Two.", 6000] as const])
    await atTime(folder, NOW + at, addRunEvent(run, { kind: "agent", text }));
  const read = { run, said: 0 };
  await atTime(folder, NOW, keepSteered(application, { ...short, ...read, at: NOW + 9000 }));
  await atTime(folder, NOW, keepSteered(application, { ...lisbon, ...read, at: NOW + 5000 }));
  await atTime(folder, NOW + MINUTE, endRun(run, "ended"));
  return { application, short, lisbon };
};

void test("of two messages sent into a turn, one read after more of its words stands below the other", () =>
  inFolder(async (folder) => {
    const { application, short } = await crossed(folder);
    await atTime(folder, NOW + 2 * MINUTE, rewindTo(application, short));
    assert.deepEqual(await told(folder, application), [LEAD, LISBON]);
    assert.deepEqual(await said(folder, application), ["One.", "Two."]);
  }));

void test("and goes with the other, as the feed shows both under it", () =>
  inFolder(async (folder) => {
    const { application, lisbon } = await crossed(folder);
    const shown = await inStore(folder, shownMessages(application));
    assert.deepEqual(
      shown.map(({ text, steered: place }) => [text, place?.words, place?.nth]),
      [
        [LEAD, undefined, undefined],
        [LISBON, 1, 2],
        [SHORT, 2, 1],
      ],
    );
    await atTime(folder, NOW + 2 * MINUTE, rewindTo(application, lisbon));
    assert.deepEqual(await told(folder, application), [LEAD]);
    assert.deepEqual(await said(folder, application), ["One."]);
  }));

void test("a clock set back before a message was sent in takes no reply said before it", () =>
  inFolder(async (folder) => {
    const at = { said: [1000, 500, 900], read: 700, kept: 2, held: 2 };
    const { application, short } = await steered(folder, at);
    await atTime(folder, NOW + 2 * MINUTE, rewindTo(application, short));
    assert.deepEqual(await said(folder, application), ["Word 1.", "Word 2."]);
  }));

void test("editing an earlier message clears the queued message and leaves it in the feed", () =>
  inFolder(async (folder) => {
    const { application, lisbon } = await threeTurns(folder);
    await sent(folder, application, JUNE, NOW + 60 * MINUTE);
    await atTime(folder, NOW + 61 * MINUTE, rewindTo(application, lisbon));
    assert.deepEqual(await inStore(folder, queuedMessages(application)), []);
    assert.deepEqual(await told(folder, application), [LEAD, SHORT]);
    const [last] = (await inStore(folder, shownMessages(application))).slice(-1);
    assert.deepEqual(last, {
      text: JUNE,
      sentAt: iso(NOW + 60 * MINUTE),
      pictures: [],
      clear: 1,
    });
  }));

// Then nobody is asked about the site, and no card is there to answer first.
for (const [once, over] of [
  ["the application is out of work", (id: number) => moveApplication(id, "applied")],
  ["the posting closed", (id: number) => keepPostingAnswer(id, "closed")],
] as const)
  void test(`it is refused while a turn works or a site waits for a yes, until ${once}`, () =>
    inFolder(async (folder) => {
      const { application, short } = await threeTurns(folder);
      const at = NOW + 60 * MINUTE;
      const refused = async () => {
        assert.equal(await atTime(folder, at, rewindTo(application, short)), false);
        assert.deepEqual(await told(folder, application), [LEAD, SHORT, LISBON]);
        assert.deepEqual(await inStore(folder, clearsOf(application)), []);
      };
      const run = await atTime(folder, at, startRun(application, "codex"));
      await refused();
      await atTime(folder, at, proposeRoute(run, ON_SITE));
      await atTime(folder, at, askSite(run, FORM_HOST));
      await atTime(folder, at, endRun(run, "ended"));
      await refused();
      await atTime(folder, at, over(application));
      assert.equal(await atTime(folder, at, rewindTo(application, short)), true);
    }));

void test("an open question refuses it, and once answered the answer and the site stay", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const short = await sent(folder, application, SHORT, NOW + MINUTE);
    const run = await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 2 * MINUTE, takeMessages(application));
    const asked = { question: "When can you start?", draft: "In May.", language: "en" };
    await atTime(folder, NOW + 3 * MINUTE, askQuestion(run, asked));
    await atTime(folder, NOW + 4 * MINUTE, endRun(run, "ended"));
    assert.equal(await atTime(folder, NOW + 5 * MINUTE, rewindTo(application, short)), false);
    const given = { number: 1, text: "In June.", save: true };
    await atTime(folder, NOW + 6 * MINUTE, answerQuestion(application, given));
    const events = async () =>
      (await inStore(folder, runsOf(application))).flatMap((each) => each.events);
    const before = await events();
    assert.equal(await atTime(folder, NOW + 7 * MINUTE, rewindTo(application, short)), true);
    assert.deepEqual(await events(), before);
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), [HOST]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
  }));

void test("only a message the person sent and a turn read can be edited from, and only once", () =>
  inFolder(async (folder) => {
    const { application, lead, short, lisbon } = await threeTurns(folder);
    const at = NOW + 60 * MINUTE;
    const go = (of: { message: number; sentAt: string }) =>
      atTime(folder, at, rewindTo(application, of));
    const queued = await sent(folder, application, JUNE, at);
    assert.equal(await go(queued), false);
    assert.equal(await go({ ...short, sentAt: iso(NOW) }), false);
    const other = await atTime(folder, at, addApplication(JOB));
    assert.equal(await atTime(folder, at, rewindTo(other, short)), false);
    assert.equal(await go(short), true);
    assert.equal(await go(short), false);
    assert.equal(await go(lisbon), false);
    // An earlier one takes the rest, and what went before keeps its own line.
    assert.equal(await go(lead), true);
    assert.deepEqual(await told(folder, application), []);
    assert.deepEqual(await said(folder, application), []);
    const shown = await inStore(folder, shownMessages(application));
    assert.deepEqual(
      shown.map(({ clear }) => clear),
      [2, 1, 1, 1],
    );
  }));

void test("a clear and an edit from a message leave each other's words out", () =>
  inFolder(async (folder) => {
    const { application, lead, lisbon } = await threeTurns(folder);
    const at = NOW + 60 * MINUTE;
    await atTime(folder, at, rewindTo(application, lisbon));
    assert.equal(await inStore(folder, canClear(application)), true);
    assert.equal(await atTime(folder, at + MINUTE, clearWords(application)), true);
    assert.equal(await inStore(folder, canClear(application)), false);
    assert.equal(await atTime(folder, at + 2 * MINUTE, rewindTo(application, lead)), false);
    const june = await sent(folder, application, JUNE, at + 3 * MINUTE);
    await turn(folder, application, at + 4 * MINUTE, "Four.");
    assert.deepEqual(await said(folder, application), ["Four."]);
    await atTime(folder, at + 6 * MINUTE, rewindTo(application, june));
    assert.deepEqual(await said(folder, application), []);
    assert.equal(await inStore(folder, canClear(application)), false);
  }));

void test("the files of a message set aside are told to no turn and take no room", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const pictures = Array.from({ length: PICTURES_MAX }, (_, at) => ({
      name: `${at}.png`,
      bytes: PNG,
    }));
    const at = NOW + MINUTE;
    const message = await atTime(
      folder,
      at,
      keepPictures(folder, application, "The errors.", pictures),
    );
    await turn(folder, application, at);
    const error = await failure(folder, keepPictures(folder, application, SHORT, pictures));
    assert.ok(error instanceof PictureRefused);
    assert.equal(error.reason, "count");
    const of = { message, sentAt: iso(at) };
    assert.equal(await atTime(folder, at + 2 * MINUTE, rewindTo(application, of)), true);
    const after = await inStore(folder, toldAfterSite(folder, application));
    assert.deepEqual(after.pictures, []);
    // The same files come back into the box, so the changed message can hold them all.
    await atTime(folder, at + 3 * MINUTE, keepPictures(folder, application, SHORT, pictures));
  }));

void test("editing from a search's words leaves it with none until the person writes again", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, startFromWords("Kestrel, frontend"));
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, takeSearchWords(application, run));
    await atTime(folder, NOW + MINUTE, endRun(run, "failed"));
    const [start] = await inStore(folder, shownMessages(application));
    const of = { message: start?.editFrom ?? 0, sentAt: iso(NOW) };
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, rewindTo(application, of)), true);
    assert.equal(await inStore(folder, searchWords(application)), undefined);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await sent(folder, application, "Kestrel, backend", NOW + 3 * MINUTE);
    assert.equal(await inStore(folder, searchWords(application)), "Kestrel, backend");
    assert.equal(await inStore(folder, dueTurn(application)), "search");
  }));

void test("a search is never told words set aside, though the clock was set back", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, startFromWords("Kestrel, frontend"));
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, takeSearchWords(application, run));
    await atTime(folder, NOW + 1000, endRun(run, "failed"));
    const [start] = await inStore(folder, shownMessages(application));
    const of = { message: start?.editFrom ?? 0, sentAt: iso(NOW) };
    assert.equal(await atTime(folder, NOW - MINUTE, rewindTo(application, of)), true);
    assert.equal(await inStore(folder, searchWords(application)), undefined);
    await sent(folder, application, "Kestrel, backend", NOW - 2 * MINUTE);
    assert.equal(await inStore(folder, searchWords(application)), "Kestrel, backend");
    const next = await atTime(folder, NOW - MINUTE, startRun(application, "codex"));
    assert.equal(
      await atTime(folder, NOW - MINUTE, takeSearchWords(application, next)),
      "Kestrel, backend",
    );
  }));
