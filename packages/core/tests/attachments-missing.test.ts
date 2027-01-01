// A sent file that is gone from the disk is named to the agent and in the feed (Next 254).
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { folderOf, keepPictures, noteMissingFiles, toldAfterSite } from "../src/attachments.ts";
import { runsOf } from "../src/runs.ts";
import { approved, atTime, inStore, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8): each file is the first bytes of its kind.
const PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0);
const JPEG = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0);
const ASKS = "The form asks this, in the picture.";

void test("a turn is told the names of the files that are gone", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const cv = { name: "notes.pdf", text: "Made-up notes.", size: 64 };
    const sent = [{ name: "gone.png", bytes: PNG }, cv, { name: "kept.jpg", bytes: JPEG }];
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, sent));
    assert.equal(
      (await inStore(folder, toldAfterSite(folder, application))).missingFiles,
      undefined,
    );
    rmSync(join(folderOf(folder, application), "1.png"));
    rmSync(join(folderOf(folder, application), "2.txt"));
    const told = await inStore(folder, toldAfterSite(folder, application));
    assert.deepEqual(told.missingFiles, ["gone.png", "notes.pdf"]);
    assert.deepEqual(
      told.pictures.map(({ name }) => name),
      ["kept.jpg"],
    );
    await atTime(
      folder,
      NOW,
      keepPictures(folder, application, ASKS, [{ name: "gone.png", bytes: PNG }]),
    );
    // A later file may share the name, as pasted pictures do, so it hides no missing one.
    const later = await inStore(folder, toldAfterSite(folder, application));
    assert.deepEqual(later.missingFiles, ["gone.png", "notes.pdf"]);
    assert.deepEqual(
      later.pictures.map(({ name }) => name),
      ["kept.jpg", "gone.png"],
    );
  }));

void test("the feed names missing files once, until others are missing", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const note = (files: readonly string[]) =>
      atTime(folder, NOW, noteMissingFiles(application, files));
    assert.equal(await note(["gone.png"]), true);
    assert.equal(await note(["gone.png"]), false);
    assert.equal(await note(["gone.png", "notes.pdf"]), true);
    const events = (await inStore(folder, runsOf(application))).flatMap((run) => run.events);
    assert.deepEqual(
      events.flatMap((event) => (event.kind === "missingFiles" ? [event.files] : [])),
      [["gone.png"], ["gone.png", "notes.pdf"]],
    );
  }));

void test("two lists of missing files are told apart though a name holds a new line", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const note = (files: readonly string[]) =>
      atTime(folder, NOW, noteMissingFiles(application, files));
    const joined = ["gone.png\nnotes.pdf"];
    const separate = ["gone.png", "notes.pdf"];
    assert.equal(await note(joined), true);
    assert.equal(await note(joined), false);
    assert.equal(await note(separate), true);
    assert.equal(await note(separate), false);
    const events = (await inStore(folder, runsOf(application))).flatMap((run) => run.events);
    assert.deepEqual(
      events.flatMap((event) => (event.kind === "missingFiles" ? [event.files] : [])),
      [joined, separate],
    );
  }));
