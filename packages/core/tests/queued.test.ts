// A message no turn has read yet (docs/T3_FEATURES.md §3): the feed marks it, the person can
// change it or take it back until a turn takes it, and none is lost to a turn that never began.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication } from "../src/applications.ts";
import {
  folderOf,
  keepPictures,
  removeMessage,
  shownMessages,
  toldPictures,
} from "../src/attachments.ts";
import {
  editMessage,
  giveBackMessages,
  keepMessage,
  queuedMessages,
  startFromWords,
  takeMessages,
  toldMessages,
} from "../src/messages.ts";
import { endRun, startRun } from "../src/runs.ts";
import { approved, atTime, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const LEAD = "Lead with the checkout work at Lumen Atlas.";
const SHORT = "Keep it short.";
const JOB = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel/frontend",
  status: "in_progress" as const,
};
const shown = (folder: string, application: number) => inStore(folder, shownMessages(application));
/** A run at work that took what was queued, as a turn does before its agent hears the task. */
const reader = async (folder: string, application: number, at: number) => {
  const run = await atTime(folder, at, startRun(application, "codex"));
  await atTime(folder, at, takeMessages(application));
  return run;
};

void test("a message is queued until a run takes it, then names that run", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    const id = await atTime(folder, NOW + MINUTE, keepMessage(application, LEAD));
    const sent = { text: LEAD, sentAt: iso(NOW + MINUTE), pictures: [] };
    assert.deepEqual(await shown(folder, application), [{ ...sent, queued: id }]);
    const run = await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    // The run is at work, and its agent has heard nothing yet.
    assert.deepEqual(await shown(folder, application), [{ ...sent, queued: id }]);
    const told = await atTime(folder, NOW + 2 * MINUTE, takeMessages(application));
    assert.deepEqual(told, { messages: [LEAD], newMessages: [LEAD] });
    assert.deepEqual(await shown(folder, application), [{ ...sent, run, editFrom: id }]);
  }));

void test("a message sent as a run began and taken by it is not new to the next", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW + 1, keepMessage(application, LEAD));
    await atTime(folder, NOW + 2, takeMessages(application));
    await atTime(folder, NOW + MINUTE, endRun(run, "ended"));
    assert.deepEqual((await inStore(folder, toldMessages(application))).newMessages, []);
  }));

void test("a run that never began gives its messages back to the queue", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    const first = await atTime(folder, NOW, keepMessage(application, LEAD));
    const read = await reader(folder, application, NOW + MINUTE);
    await atTime(folder, NOW + MINUTE, endRun(read, "ended"));
    const second = await atTime(folder, NOW + 2 * MINUTE, keepMessage(application, SHORT));
    const run = await reader(folder, application, NOW + 3 * MINUTE);
    assert.deepEqual(await inStore(folder, queuedMessages(application)), []);
    await inStore(folder, giveBackMessages(run));
    assert.deepEqual(
      (await shown(folder, application)).map(({ queued }) => queued),
      [undefined, second],
    );
    assert.notEqual(first, second);
  }));

void test("a queued message can be changed, and keeps when it was sent and its place", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    const id = await atTime(folder, NOW, keepMessage(application, LEAD));
    await atTime(folder, NOW + MINUTE, keepMessage(application, SHORT));
    const change = { message: id, sentAt: iso(NOW), text: "Lead with maps." };
    assert.equal(await inStore(folder, editMessage(application, change)), true);
    assert.deepEqual(
      (await shown(folder, application)).map(({ text, sentAt }) => [text, sentAt]),
      [
        ["Lead with maps.", iso(NOW)],
        [SHORT, iso(NOW + MINUTE)],
      ],
    );
  }));

void test("a message a run took stays as it was read, whatever the person asks of it", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    const id = await atTime(folder, NOW, keepMessage(application, LEAD));
    const of = { message: id, sentAt: iso(NOW) };
    await reader(folder, application, NOW + MINUTE);
    assert.equal(await inStore(folder, editMessage(application, { ...of, text: SHORT })), false);
    assert.equal(await inStore(folder, removeMessage(folder, application, of)), false);
    assert.deepEqual((await inStore(folder, toldMessages(application))).messages, [LEAD]);
  }));

void test("a late second press on Remove takes no other message with the same number", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    const other = await atTime(folder, NOW, addApplication(JOB));
    const id = await atTime(folder, NOW, keepMessage(application, LEAD));
    const of = { message: id, sentAt: iso(NOW) };
    assert.equal(await inStore(folder, removeMessage(folder, other, of)), false);
    assert.equal(await inStore(folder, removeMessage(folder, application, of)), true);
    // SQLite gives the highest number out again once its row is gone.
    const next = await atTime(folder, NOW + MINUTE, keepMessage(application, SHORT));
    assert.equal(next, id);
    assert.equal(await inStore(folder, removeMessage(folder, application, of)), false);
    assert.equal(await inStore(folder, editMessage(application, { ...of, text: "" })), false);
    assert.deepEqual((await inStore(folder, toldMessages(application))).messages, [SHORT]);
  }));

const PICTURE = {
  name: "form.png",
  bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]),
};

void test("a queued message goes with its files", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const keep = (text: string) => keepPictures(folder, application, text, [PICTURE]);
    await atTime(folder, NOW, keep(LEAD));
    const id = await atTime(folder, NOW + MINUTE, keep(SHORT));
    const files = folderOf(folder, application);
    assert.equal(readdirSync(files).length, 2);
    const of = { message: id, sentAt: iso(NOW + MINUTE) };
    assert.equal(await inStore(folder, removeMessage(folder, application, of)), true);
    assert.ok(existsSync(files));
    assert.equal(readdirSync(files).length, 1);
    const left = await shown(folder, application);
    assert.deepEqual(
      left.map(({ text, pictures }) => [text, pictures.length]),
      [[LEAD, 1]],
    );
  }));

/** An application whose one queued message holds one picture. */
const withPicture = async (folder: string) => {
  const application = await approved(folder);
  const keep = keepPictures(folder, application, LEAD, [PICTURE]);
  const id = await atTime(folder, NOW, keep);
  const remove = () =>
    inStore(folder, removeMessage(folder, application, { message: id, sentAt: iso(NOW) }));
  const files = folderOf(folder, application);
  const queued = async () =>
    (await shown(folder, application)).map((sent) => [sent.queued, sent.pictures.length]);
  return { application, keep, id, remove, files, queued };
};

void test("a message whose file can't be removed stays queued, and goes on the next try", () =>
  inFolder(async (folder) => {
    const { keep, id, remove, files, queued } = await withPicture(folder);
    const [name = ""] = readdirSync(files);
    // A folder in the file's place can't be removed as a file, as one held open on Windows can't.
    rmSync(join(files, name));
    mkdirSync(join(files, name));
    await assert.rejects(remove());
    assert.deepEqual(await queued(), [[id, 1]]);
    rmSync(join(files, name), { recursive: true });
    assert.equal(await remove(), true);
    assert.deepEqual(await queued(), []);
    // SQLite gives the picture's number out again, and its file can be written.
    await atTime(folder, NOW, keep);
    assert.deepEqual(readdirSync(files), [name]);
  }));

void test("a message keeps all its files when one of them can't be removed", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const two = [PICTURE, { ...PICTURE, name: "second.png" }];
    const id = await atTime(folder, NOW, keepPictures(folder, application, LEAD, two));
    const files = folderOf(folder, application);
    const [, second = ""] = readdirSync(files).toSorted();
    const away = join(folder, "away");
    renameSync(join(files, second), away);
    mkdirSync(join(files, second));
    const remove = () =>
      inStore(folder, removeMessage(folder, application, { message: id, sentAt: iso(NOW) }));
    await assert.rejects(remove());
    rmSync(join(files, second), { recursive: true });
    renameSync(away, join(files, second));
    await reader(folder, application, NOW + MINUTE);
    const told = await inStore(folder, toldPictures(folder, application));
    assert.deepEqual(
      told.map(({ name }) => name),
      [PICTURE.name, "second.png"],
    );
  }));

void test("a message whose folder is gone can still be removed", () =>
  inFolder(async (folder) => {
    const { remove, files, queued } = await withPicture(folder);
    rmSync(files, { recursive: true });
    assert.equal(await remove(), true);
    assert.deepEqual(await queued(), []);
  }));

void test("a message is not removed through a folder that is a link", () =>
  inFolder(async (folder) => {
    const { id, remove, files, queued } = await withPicture(folder);
    const other = join(folder, "other");
    renameSync(files, other);
    symlinkSync(other, files, "junction");
    await assert.rejects(remove());
    assert.equal(readdirSync(other).length, 1);
    assert.deepEqual(await queued(), [[id, 1]]);
  }));

void test("the pictures of a message no run took are told to no turn", () =>
  inFolder(async (folder) => {
    const { application } = await withPicture(folder);
    const told = () => inStore(folder, toldPictures(folder, application));
    assert.equal((await told()).length, 0);
    await reader(folder, application, NOW + MINUTE);
    assert.equal((await told()).length, 1);
    // Sent once the turn had its messages, so its row still offers Remove.
    const later = keepPictures(folder, application, LEAD, [{ ...PICTURE, name: "later.png" }]);
    await atTime(folder, NOW + 2 * MINUTE, later);
    assert.deepEqual(
      (await told()).map(({ name }) => name),
      [PICTURE.name],
    );
  }));

void test("the words a search starts from are never queued, so they stand as sent", () =>
  inFolder(async (folder) => {
    const application = await atTime(
      folder,
      NOW,
      startFromWords("Kestrel Maps, frontend engineer"),
    );
    const later = await atTime(folder, NOW + MINUTE, keepMessage(application, LEAD));
    assert.deepEqual(
      (await shown(folder, application)).map(({ queued, run }) => [queued, run]),
      [
        [undefined, undefined],
        [later, undefined],
      ],
    );
    const id = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* sql<{ id: number }>`SELECT MIN(id) AS id FROM messages`;
    });
    const [words] = await inStore(folder, id);
    const of = { message: words?.id ?? -1, sentAt: iso(NOW) };
    assert.equal(await inStore(folder, removeMessage(folder, application, of)), false);
  }));
