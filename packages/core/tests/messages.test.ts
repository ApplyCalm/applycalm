// What the person wrote to the agent in an application's message box (docs/T3_FEATURES.md §3),
// which every later turn of the application reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication, ApplicationNotFound, listApplications } from "../src/applications.ts";
import { handOff } from "../src/fill.ts";
import {
  keepMessage,
  keepMessageStarts,
  messagesOf,
  startFromWords,
  startsOnMessage,
  takeMessages,
  toldMessages,
} from "../src/messages.ts";
import { endRun, keepFound, startRun } from "../src/runs.ts";
import { keptAlongside } from "./alongside.ts";
import { atTime, failure, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const LEAD = "Lead with the checkout work at Lumen Atlas.";
const ARABIC = "اذكر خبرتي في الخرائط أولًا.";
const job = (path: string) => ({
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: `https://jobs.example.com/${path}`,
  status: "in_progress" as const,
});

void test("each message is kept with when the person sent it, the first first", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(job("kestrel/frontend")));
    await atTime(folder, NOW + MINUTE, keepMessage(application, LEAD));
    await atTime(folder, NOW + 2 * MINUTE, keepMessage(application, ARABIC));
    assert.deepEqual(await inStore(folder, messagesOf(application)), [
      { text: LEAD, sentAt: iso(NOW + MINUTE) },
      { text: ARABIC, sentAt: iso(NOW + 2 * MINUTE) },
    ]);
  }));

void test("an application reads only its own messages", () =>
  inFolder(async (folder) => {
    const first = await atTime(folder, NOW, addApplication(job("kestrel/frontend")));
    const second = await atTime(folder, NOW, addApplication(job("orchard-lane/support")));
    await atTime(folder, NOW + MINUTE, keepMessage(first, LEAD));
    assert.deepEqual(await inStore(folder, messagesOf(second)), []);
  }));

void test("a message to an application that does not exist is not kept", () =>
  inFolder(async (folder) => {
    assert.deepEqual(
      await failure(folder, keepMessage(7, LEAD)),
      new ApplicationNotFound({ id: 7 }),
    );
    assert.deepEqual(await failure(folder, messagesOf(7)), new ApplicationNotFound({ id: 7 }));
  }));

void test("a message is new to the next turn only, which reads it once at work", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(job("kestrel/frontend")));
    await atTime(folder, NOW + MINUTE, keepMessage(application, LEAD));
    // Before any turn, every message is new.
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [LEAD],
      newMessages: [LEAD],
    });
    // A turn reads its messages once its run is at work, so that run makes none old yet.
    const first = await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    assert.deepEqual(await atTime(folder, NOW + 2 * MINUTE, takeMessages(application)), {
      messages: [LEAD],
      newMessages: [LEAD],
    });
    await atTime(folder, NOW + 2 * MINUTE, endRun(first, "ended"));
    await atTime(folder, NOW + 3 * MINUTE, keepMessage(application, ARABIC));
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [LEAD, ARABIC],
      newMessages: [ARABIC],
    });
    const second = await atTime(folder, NOW + 4 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 4 * MINUTE, takeMessages(application));
    await atTime(folder, NOW + 4 * MINUTE, endRun(second, "ended"));
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [LEAD, ARABIC],
      newMessages: [],
    });
  }));

const WORDS = "Kestrel Maps, frontend engineer";

void test("an application started from words has no link, and the words as its first message", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, startFromWords(WORDS));
    assert.deepEqual(await inStore(folder, messagesOf(application)), [
      { text: WORDS, sentAt: iso(NOW) },
    ]);
    const [kept] = await inStore(folder, listApplications);
    assert.deepEqual([kept?.id, kept?.sourceUrl, kept?.status], [application, null, "in_progress"]);
  }));

void test("a search reads no message, so one sent before the page was found is new to the turn that reads it", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, startFromWords(WORDS));
    const first = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    const noPage = { kind: "ended", reason: "noPage" } as const;
    await atTime(folder, NOW + MINUTE, endRun(first, "failed", noPage));
    await atTime(folder, NOW + 2 * MINUTE, keepMessage(application, LEAD));
    const second = await atTime(folder, NOW + 3 * MINUTE, startRun(application, "codex"));
    const found = "https://kestrelmaps.example/careers/frontend-maps";
    await atTime(folder, NOW + 3 * MINUTE, keepFound(application, second, found));
    await atTime(folder, NOW + 3 * MINUTE, endRun(second, "ended"));
    // The search read the starting words. The later message is new: no turn has read it.
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [WORDS, LEAD],
      newMessages: [LEAD],
    });
    const read = await atTime(folder, NOW + 4 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 4 * MINUTE, takeMessages(application));
    await atTime(folder, NOW + 4 * MINUTE, endRun(read, "ended"));
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [WORDS, LEAD],
      newMessages: [],
    });
  }));

void test("a message starts a search only when the application never began one", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, startFromWords(WORDS));
    const starts = () => inStore(folder, startsOnMessage(application));
    // The app owes the search, as after a quit before it began, and nothing else could start it.
    assert.equal(await starts(), true);
    const searched = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, endRun(searched, "failed", { kind: "ended", reason: "noPage" }));
    // Try again repeats a search that ran, and a message does not.
    assert.equal(await starts(), false);
    const again = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(
      folder,
      NOW,
      keepFound(application, again, "https://kestrelmaps.example/careers/frontend-maps"),
    );
    await atTime(folder, NOW, endRun(again, "ended"));
    // With the link kept, the first turn is due, and a message starts it.
    assert.equal(await starts(), true);
  }));

void test("a message starts no first turn while the tab is the person's after its handoff, as at a sign-in", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(job("kestrel/frontend")));
    const starts = () => inStore(folder, startsOnMessage(application));
    const first = await atTime(folder, NOW, startRun(application, "codex"));
    const signIn = { reason: "login_required", message: "Sign in, then hand back." } as const;
    await atTime(folder, NOW + MINUTE, handOff(first, signIn));
    await atTime(folder, NOW + MINUTE, endRun(first, "ended"));
    assert.equal(await starts(), false);
    // The turn after their Hand back read nothing, so the page still waits for one, not for a message.
    const second = await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 3 * MINUTE, endRun(second, "ended"));
    assert.equal(await starts(), false);
    // One that ended early has Try again, and a message starts the next as that does.
    const third = await atTime(folder, NOW + 4 * MINUTE, startRun(application, "codex"));
    await atTime(
      folder,
      NOW + 5 * MINUTE,
      endRun(third, "failed", { kind: "ended", reason: "codexError" }),
    );
    assert.equal(await starts(), true);
  }));

void test("a message is kept with whether it starts the turn due, in one write", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, startFromWords(WORDS));
    // The search never began, so the message starts it.
    assert.equal(await atTime(folder, NOW + MINUTE, keepMessageStarts(application, LEAD)), true);
    const searched = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    await atTime(
      folder,
      NOW + MINUTE,
      endRun(searched, "failed", { kind: "ended", reason: "noPage" }),
    );
    assert.equal(
      await atTime(folder, NOW + 2 * MINUTE, keepMessageStarts(application, ARABIC)),
      false,
    );
    const kept = await inStore(folder, messagesOf(application));
    assert.deepEqual(
      kept.map(({ text }) => text),
      [WORDS, LEAD, ARABIC],
    );
    assert.deepEqual(
      await failure(folder, keepMessageStarts(7, LEAD)),
      new ApplicationNotFound({ id: 7 }),
    );
  }));

void test("a message is not kept when whether it starts a turn cannot be read", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, startFromWords(WORDS));
    const searched = await atTime(folder, NOW, startRun(application, "codex"));
    // A run whose events no longer read, as a damaged file would leave it.
    const damage = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE agent_runs SET events_json = ${"{"} WHERE id = ${searched}`;
    });
    await inStore(folder, damage);
    await assert.rejects(atTime(folder, NOW + MINUTE, keepMessageStarts(application, LEAD)));
    const kept = await inStore(folder, messagesOf(application));
    assert.deepEqual(
      kept.map(({ text }) => text),
      [WORDS],
    );
  }));

void test("a message and whether it starts a turn hold the store for no turn, though the fiber may yield", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, startFromWords(WORDS));
    const keeping = keepMessageStarts(application, LEAD);
    const { kept, loop, fiber } = await keptAlongside(folder, application, keeping);
    assert.deepEqual([...loop.failed, ...fiber.failed], []);
    assert.ok(kept && loop.writes > 0 && fiber.writes > 0);
    const texts = await inStore(folder, messagesOf(application));
    assert.deepEqual(
      texts.map(({ text }) => text),
      [WORDS, LEAD],
    );
  }));
