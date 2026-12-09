// The pictures the person attaches to a message (docs/T3_FEATURES.md §3), which only the turns
// after the site is confirmed read (PROGRESS, Questions 68).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, applicationFolder, ApplicationNotFound } from "../src/applications.ts";
import {
  keepPictures,
  PICTURE_BYTES_MAX,
  PICTURE_NAME_MAX,
  PictureRefused,
  PICTURES_BYTES_MAX,
  PICTURES_MAX,
  toldPictures,
} from "../src/attachments.ts";
import { messagesOf } from "../src/messages.ts";
import { PRIVATE_FILE_MODE } from "../src/private-file.ts";
import { listConfirmedSites, revokeConfirmedSite } from "../src/runs.ts";
import { approved, atTime, failure, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8): each file is the first bytes of its kind, then filler.
const filled = (head: readonly number[], size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set(head);
  return bytes;
};
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (size = 64) => filled(PNG_HEAD, size);
const JPEG = filled([0xff, 0xd8, 0xff, 0xe0], 64);
const GIF = filled([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 64);
const WEBP = filled([0x52, 0x49, 0x46, 0x46, 0x38, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], 64);
const PDF = filled([0x25, 0x50, 0x44, 0x46, 0x2d], 64);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
const MIB = 1024 * 1024;
const ASKS = "The form asks this, in the picture.";
const NOT_STARTED = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/orchard-lane/support",
  status: "in_progress" as const,
};

const one = (name: string, size: number) => [{ name, bytes: png(size) }];
const named = (length: number) => [{ name: "n".repeat(length), bytes: png() }];

const stored = async (folder: string, application: number) => {
  const dir = await inStore(folder, applicationFolder(application));
  assert.ok(dir !== null);
  return join(folder, dir, "attachments");
};
const filesIn = (dir: string) => (existsSync(dir) ? readdirSync(dir).toSorted() : []);

void test("a message is kept with its pictures, each told by its bytes, in the order sent", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const sent = [
      { name: "question.png", bytes: png() },
      { name: "photo.jpg", bytes: JPEG },
      { name: "moving.gif", bytes: GIF },
      // The name says nothing: these bytes are WebP.
      { name: "form.png", bytes: WEBP },
    ];
    await atTime(folder, NOW + MINUTE, keepPictures(folder, application, ASKS, sent));
    assert.deepEqual(await inStore(folder, messagesOf(application)), [
      { text: ASKS, sentAt: iso(NOW + MINUTE) },
    ]);
    assert.deepEqual(await inStore(folder, toldPictures(folder, application)), [
      { name: "question.png", kind: "png", bytes: png() },
      { name: "photo.jpg", kind: "jpeg", bytes: JPEG },
      { name: "moving.gif", kind: "gif", bytes: GIF },
      { name: "form.png", kind: "webp", bytes: WEBP },
    ]);
  }));

void test("a picture's file is the person's alone, in the application's folder, under no name of theirs", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const sent = [{ name: "../../outside.png", bytes: png() }];
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, sent));
    const dir = await stored(folder, application);
    assert.deepEqual(filesIn(dir), ["1.png"]);
    assert.equal(statSync(join(dir, "1.png")).mode & 0o777, PRIVATE_FILE_MODE);
    assert.deepEqual(await inStore(folder, toldPictures(folder, application)), [
      { name: "../../outside.png", kind: "png", bytes: png() },
    ]);
  }));

void test("a file that is no GIF, JPEG, PNG or WebP by its bytes is refused, whatever its name", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    for (const bytes of [PDF, SVG, new Uint8Array(0), filled([0x52, 0x49, 0x46, 0x46], 64)]) {
      const sent = [
        { name: "first.png", bytes: png() },
        { name: "second.png", bytes },
      ];
      assert.deepEqual(
        await failure(folder, keepPictures(folder, application, ASKS, sent)),
        new PictureRefused({ reason: "kind", name: "second.png" }),
      );
    }
    // Nothing of a refused message is kept: no message, no row and no file.
    assert.deepEqual(await inStore(folder, messagesOf(application)), []);
    assert.deepEqual(await inStore(folder, toldPictures(folder, application)), []);
    assert.deepEqual(filesIn(await stored(folder, application)), []);
  }));

void test("a picture whose file cannot be written leaves no message and no file of the others", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const dir = await stored(folder, application);
    mkdirSync(dir);
    // The second picture's file is there already, and may not be written.
    writeFileSync(join(dir, "2.png"), "", { mode: 0o400 });
    const sent = [
      { name: "first.png", bytes: png() },
      { name: "second.png", bytes: png() },
    ];
    await assert.rejects(inStore(folder, keepPictures(folder, application, ASKS, sent)), /EACCES/u);
    assert.deepEqual(await inStore(folder, messagesOf(application)), []);
    assert.deepEqual(filesIn(dir), []);
    // The next message's pictures take the ids the lost ones had.
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, sent));
    assert.deepEqual(filesIn(dir), ["1.png", "2.png"]);
  }));

void test("a picture past the size of one is refused, and one at it is kept", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const over = [{ name: "large.png", bytes: png(PICTURE_BYTES_MAX + 1) }];
    assert.deepEqual(
      await failure(folder, keepPictures(folder, application, ASKS, over)),
      new PictureRefused({ reason: "size", name: "large.png" }),
    );
    const at = [{ name: "large.png", bytes: png(PICTURE_BYTES_MAX) }];
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, at));
    assert.equal((await inStore(folder, toldPictures(folder, application))).length, 1);
  }));

void test("an application's pictures stop at their size together, over every message", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const part = Math.floor(PICTURES_BYTES_MAX / 3);
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, one("a.png", part)));
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, one("b.png", part)));
    assert.deepEqual(
      await failure(folder, keepPictures(folder, application, ASKS, one("c.png", part + 3 * MIB))),
      new PictureRefused({ reason: "total" }),
    );
    assert.equal((await inStore(folder, messagesOf(application))).length, 2);
    assert.deepEqual(filesIn(await stored(folder, application)), ["1.png", "2.png"]);
  }));

void test("an application's pictures stop at their count, over every message", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const many = Array.from({ length: PICTURES_MAX }, (_, at) => ({
      name: `${at}.png`,
      bytes: png(),
    }));
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, many));
    assert.deepEqual(
      await failure(
        folder,
        keepPictures(folder, application, ASKS, [{ name: "more.png", bytes: png() }]),
      ),
      new PictureRefused({ reason: "count" }),
    );
    assert.equal((await inStore(folder, toldPictures(folder, application))).length, PICTURES_MAX);
  }));

void test("more pictures in one message than an application may hold are refused before any is read", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    // The first is no picture, which a check of each one would have said first.
    const many = Array.from({ length: PICTURES_MAX + 1 }, (_, at) => ({
      name: `${at}.png`,
      bytes: at === 0 ? PDF : png(),
    }));
    assert.deepEqual(
      await failure(folder, keepPictures(folder, application, ASKS, many)),
      new PictureRefused({ reason: "count" }),
    );
  }));

void test("a picture whose name is longer than a file's name may be is refused, and one at that length is kept", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    assert.deepEqual(
      await failure(folder, keepPictures(folder, application, ASKS, named(PICTURE_NAME_MAX + 1))),
      new PictureRefused({ reason: "name" }),
    );
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, named(PICTURE_NAME_MAX)));
    assert.equal((await inStore(folder, toldPictures(folder, application))).length, 1);
  }));

void test("no picture is kept before the job, its route and its site are ready", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(NOT_STARTED));
    const sent = [{ name: "question.png", bytes: png() }];
    assert.deepEqual(
      await failure(folder, keepPictures(folder, application, ASKS, sent)),
      new PictureRefused({ reason: "early" }),
    );
    assert.deepEqual(await inStore(folder, messagesOf(application)), []);
    assert.deepEqual(
      await failure(folder, keepPictures(folder, 7, ASKS, sent)),
      new ApplicationNotFound({ id: 7 }),
    );
  }));

void test("a turn is told no picture once the site is no longer confirmed", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const sent = [{ name: "question.png", bytes: png() }];
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, sent));
    const [site] = await inStore(folder, listConfirmedSites);
    assert.ok(site !== undefined);
    await inStore(folder, revokeConfirmedSite(site.id));
    assert.deepEqual(await inStore(folder, toldPictures(folder, application)), []);
    // The picture stays the person's: it is kept, and only not told.
    assert.deepEqual(filesIn(await stored(folder, application)), ["1.png"]);
  }));

void test("an application is told only its own pictures", () =>
  inFolder(async (folder) => {
    const first = await approved(folder);
    await atTime(folder, NOW, keepPictures(folder, first, ASKS, [{ name: "a.png", bytes: png() }]));
    const other = await atTime(folder, NOW, addApplication(NOT_STARTED));
    assert.deepEqual(await inStore(folder, toldPictures(folder, other)), []);
  }));
