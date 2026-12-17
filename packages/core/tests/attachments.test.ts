// The pictures the person attaches to a message (docs/T3_FEATURES.md §3), which only the turns
// after the site is confirmed read (PROGRESS, Questions 68).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { addApplication, applicationFolder, ApplicationNotFound } from "../src/applications.ts";
import {
  keepPictures,
  PictureRefused,
  shownDocument,
  shownMessages,
  shownPicture,
  toldPictures,
} from "../src/attachments.ts";
import { keepMessage, messagesOf } from "../src/messages.ts";
import {
  PICTURE_BYTES_MAX,
  PICTURE_NAME_MAX,
  PICTURES_BYTES_MAX,
  PICTURES_MAX,
} from "../src/picture-kind.ts";
import { PRIVATE_FILE_MODE } from "../src/private-file.ts";
import { listConfirmedSites, revokeConfirmedSite } from "../src/runs.ts";
import { picturesAlongside } from "./alongside.ts";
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
// One more than half of what an application may hold, so two such messages do not both fit.
const overHalf = (name: string) =>
  Array.from({ length: PICTURES_MAX / 2 + 1 }, (_, at) => ({
    name: `${name}-${at}.png`,
    bytes: png(32 + at),
  }));

const stored = (folder: string, application: number) =>
  join(folder, "attachments", String(application));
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
    const kept = await atTime(folder, NOW + MINUTE, keepPictures(folder, application, ASKS, sent));
    // The message is the application's first, so its id is 1.
    assert.equal(kept, 1);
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

void test("a picture's file is the person's alone, under no name of theirs", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const sent = [{ name: "../../outside.png", bytes: png() }];
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, sent));
    const dir = stored(folder, application);
    assert.deepEqual(filesIn(dir), ["1.png"]);
    assert.equal(statSync(join(dir, "1.png")).mode & 0o777, PRIVATE_FILE_MODE);
    assert.deepEqual(await inStore(folder, toldPictures(folder, application)), [
      { name: "../../outside.png", kind: "png", bytes: png() },
    ]);
  }));

// The upload tool sends a form any file of the application's folder (ARCHITECTURE §4), and whether
// a picture may go into a form is the owner's to say (PROGRESS, Next 148).
void test("a picture's file is outside the application's folder, where the upload tool takes none", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, one("a.png", 64)));
    const own = await inStore(folder, applicationFolder(application));
    assert.ok(own !== null);
    const [file] = filesIn(stored(folder, application));
    assert.equal(file, "1.png");
    const fromOwn = relative(join(folder, own), join(stored(folder, application), "1.png"));
    assert.ok(fromOwn.startsWith(".."), fromOwn);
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
        new PictureRefused({ reason: "kind", picture: "second.png" }),
      );
    }
    // Nothing of a refused message is kept: no message, no row and no file.
    assert.deepEqual(await inStore(folder, messagesOf(application)), []);
    assert.deepEqual(await inStore(folder, toldPictures(folder, application)), []);
    assert.deepEqual(filesIn(stored(folder, application)), []);
  }));

void test("a picture whose file cannot be written leaves no message and no file of the others", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const dir = stored(folder, application);
    mkdirSync(dir, { recursive: true });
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

void test("a message's pictures are kept with the store held for no turn of the event loop or a fiber", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const sent = [
      { name: "first.png", bytes: png() },
      { name: "second.png", bytes: png() },
    ];
    const { kept, loop, fiber } = await picturesAlongside(folder, application, ASKS, sent);
    assert.deepEqual([...loop.failed, ...fiber.failed], []);
    assert.ok(kept && loop.writes > 0 && fiber.writes > 0);
    assert.deepEqual(filesIn(stored(folder, application)), ["1.png", "2.png"]);
  }));

void test("a picture whose file cannot be written is undone with the store held for no turn", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const dir = stored(folder, application);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "2.png"), "", { mode: 0o400 });
    const sent = [
      { name: "first.png", bytes: png() },
      { name: "second.png", bytes: png() },
    ];
    const { kept, loop, fiber } = await picturesAlongside(folder, application, ASKS, sent);
    assert.deepEqual([...loop.failed, ...fiber.failed], []);
    assert.ok(!kept && loop.writes > 0 && fiber.writes > 0);
    assert.deepEqual(filesIn(dir), []);
  }));

void test("a picture past the size of one is refused, and one at it is kept", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const over = [{ name: "large.png", bytes: png(PICTURE_BYTES_MAX + 1) }];
    assert.deepEqual(
      await failure(folder, keepPictures(folder, application, ASKS, over)),
      new PictureRefused({ reason: "size", picture: "large.png" }),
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
    assert.deepEqual(filesIn(stored(folder, application)), ["1.png", "2.png"]);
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
    assert.deepEqual(filesIn(stored(folder, application)), ["1.png"]);
    assert.deepEqual(
      await failure(folder, keepPictures(folder, application, ASKS, sent)),
      new PictureRefused({ reason: "early" }),
    );
  }));

void test("an application holds pictures up to its size together, and not one past it", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const sent = [
      { name: "a.png", bytes: png(PICTURE_BYTES_MAX) },
      { name: "b.png", bytes: png(PICTURES_BYTES_MAX - PICTURE_BYTES_MAX - 64) },
      { name: "c.png", bytes: png(64) },
    ];
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, sent));
    assert.deepEqual(
      await failure(folder, keepPictures(folder, application, ASKS, one("d.png", 64))),
      new PictureRefused({ reason: "total" }),
    );
    assert.equal((await inStore(folder, toldPictures(folder, application))).length, 3);
  }));

void test("a message without a picture is kept as any message, before the site too", () =>
  inFolder(async (folder) => {
    const early = await atTime(folder, NOW, addApplication(NOT_STARTED));
    const ready = await approved(folder);
    for (const application of [early, ready]) {
      await atTime(folder, NOW, keepPictures(folder, application, ASKS, []));
      assert.deepEqual(await inStore(folder, messagesOf(application)), [
        { text: ASKS, sentAt: iso(NOW) },
      ]);
      assert.equal(existsSync(stored(folder, application)), false);
    }
  }));

// The person can take a file out of their own folder. The turns go on with the pictures left.
void test("a picture whose file is gone is left out of what a turn is told", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const sent = [
      { name: "gone.png", bytes: png() },
      { name: "kept.jpg", bytes: JPEG },
    ];
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, sent));
    rmSync(join(stored(folder, application), "1.png"));
    assert.deepEqual(await inStore(folder, toldPictures(folder, application)), [
      { name: "kept.jpg", kind: "jpeg", bytes: JPEG },
    ]);
  }));

void test("two messages sent at once each keep their own pictures, within the application's count", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const both = [overHalf("a"), overHalf("b")].map((sent) =>
      Effect.result(keepPictures(folder, application, ASKS, sent)),
    );
    const ended = await atTime(folder, NOW, Effect.all(both, { concurrency: 2 }));
    assert.deepEqual(ended.map(({ _tag }) => _tag).toSorted(), ["Failure", "Success"]);
    const told = await inStore(folder, toldPictures(folder, application));
    assert.equal(told.length, PICTURES_MAX / 2 + 1);
    // Each file holds the bytes of the picture its row names.
    assert.deepEqual(
      told.map(({ name, bytes }) => [name.slice(2), bytes.length]),
      overHalf("a").map(({ name, bytes }) => [name.slice(2), bytes.length]),
    );
    assert.equal(new Set(told.map(({ name }) => name.slice(0, 1))).size, 1);
    assert.equal((await inStore(folder, messagesOf(application))).length, 1);
  }));

void test("an application is told only its own pictures", () =>
  inFolder(async (folder) => {
    const first = await approved(folder);
    const other = await approved(folder);
    await atTime(folder, NOW, keepPictures(folder, first, ASKS, one("a.png", 64)));
    assert.deepEqual(await inStore(folder, toldPictures(folder, other)), []);
    await atTime(folder, NOW, keepPictures(folder, other, ASKS, one("b.png", 32)));
    const names = async (application: number) =>
      (await inStore(folder, toldPictures(folder, application))).map(({ name }) => name);
    assert.deepEqual(await names(first), ["a.png"]);
    assert.deepEqual(await names(other), ["b.png"]);
  }));

void test("the feed is given each message with the names of its own pictures, and no bytes", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW, keepMessage(application, "Lead with the map work."));
    const sent = [
      { name: "question.png", bytes: png() },
      { name: "photo.jpg", bytes: JPEG },
    ];
    await atTime(folder, NOW + MINUTE, keepPictures(folder, application, ASKS, sent));
    await atTime(
      folder,
      NOW + 2 * MINUTE,
      keepPictures(folder, application, "And this one.", one("later.png", 64)),
    );
    assert.deepEqual(await inStore(folder, shownMessages(application)), [
      { text: "Lead with the map work.", sentAt: iso(NOW), pictures: [] },
      {
        text: ASKS,
        sentAt: iso(NOW + MINUTE),
        pictures: [
          { id: 1, name: "question.png" },
          { id: 2, name: "photo.jpg" },
        ],
      },
      {
        text: "And this one.",
        sentAt: iso(NOW + 2 * MINUTE),
        pictures: [{ id: 3, name: "later.png" }],
      },
    ]);
    // What a turn before the site reads of the messages is as it was: words alone.
    assert.deepEqual(await inStore(folder, messagesOf(application)), [
      { text: "Lead with the map work.", sentAt: iso(NOW) },
      { text: ASKS, sentAt: iso(NOW + MINUTE) },
      { text: "And this one.", sentAt: iso(NOW + 2 * MINUTE) },
    ]);
  }));

void test("the feed of an application that is gone fails as its messages do", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await failure(folder, shownMessages(41)), new ApplicationNotFound({ id: 41 }));
  }));

void test("a picture is shown to the person with the kind its bytes had, the site confirmed or not", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    // The name says PNG, and the bytes are WebP.
    const sent = [{ name: "form.png", bytes: WEBP }];
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, sent));
    assert.deepEqual(await inStore(folder, shownPicture(folder, application, 1)), {
      kind: "webp",
      bytes: WEBP,
    });
    const [site] = await inStore(folder, listConfirmedSites);
    assert.ok(site !== undefined);
    await inStore(folder, revokeConfirmedSite(site.id));
    assert.deepEqual(await inStore(folder, toldPictures(folder, application)), []);
    assert.deepEqual(await inStore(folder, shownPicture(folder, application, 1)), {
      kind: "webp",
      bytes: WEBP,
    });
  }));

void test("the feed shows only its own attachments of the requested kind while the files exist", () =>
  inFolder(async (folder) => {
    const mine = await approved(folder);
    const other = await atTime(folder, NOW, addApplication(NOT_STARTED));
    await atTime(folder, NOW, keepPictures(folder, mine, ASKS, one("question.png", 64)));
    assert.equal(await inStore(folder, shownPicture(folder, other, 1)), null);
    assert.equal(await inStore(folder, shownPicture(folder, mine, 2)), null);
    const doc = { name: "example.pdf", size: 1234, text: "عمل\n  Example  <b>literal</b>\n" };
    await atTime(folder, NOW, keepPictures(folder, mine, ASKS, [doc]));
    const read = (app: number, id: number) => inStore(folder, shownDocument(folder, app, id));
    assert.equal(await read(mine, 2), doc.text);
    assert.equal(await read(other, 2), null);
    assert.equal(await read(mine, 1), null);
    assert.equal(await read(mine, 3), null);
    rmSync(join(stored(folder, mine), "2.txt"));
    assert.equal(await read(mine, 2), null);
    rmSync(join(stored(folder, mine), "1.png"));
    assert.equal(await inStore(folder, shownPicture(folder, mine, 1)), null);
  }));
