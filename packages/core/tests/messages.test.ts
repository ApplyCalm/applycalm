// What the person wrote to the agent in an application's message box (docs/T3_FEATURES.md §3),
// which every later turn of the application reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, ApplicationNotFound } from "../src/applications.ts";
import { keepMessage, messagesOf, toldMessages } from "../src/messages.ts";
import { startRun } from "../src/runs.ts";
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

void test("a message is new to the next turn only, the first that starts after it was sent", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(job("kestrel/frontend")));
    await atTime(folder, NOW + MINUTE, keepMessage(application, LEAD));
    // Before any turn, every message is new.
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [LEAD],
      newMessages: [LEAD],
    });
    await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 3 * MINUTE, keepMessage(application, ARABIC));
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [LEAD, ARABIC],
      newMessages: [ARABIC],
    });
    await atTime(folder, NOW + 4 * MINUTE, startRun(application, "codex"));
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [LEAD, ARABIC],
      newMessages: [],
    });
  }));
