// The messages the person put aside in an application (docs/T3_FEATURES.md §3) stay on this
// computer, in a file that is theirs alone. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { deletedIn, deleteApplication } from "../src/delete.ts";
import type { Mark } from "../src/mention-marks.ts";
import type { PointedField } from "../src/message-fields.ts";
import { dropStashed, putAside, readStash } from "../src/message-stash.ts";
import { PRIVATE_FILE_MODE } from "../src/private-file.ts";
import { STASH_MOST } from "../src/stashed-message.ts";
import { approved, inStore } from "./filling.ts";
import { inFolder } from "./folder.ts";
import { keptMode } from "./kept-mode.ts";

const APPLICATION = 12;
const asItIs: Mark = (mention) => mention;
const FIELD: PointedField = {
  question: "Notice period",
  kind: "textbox",
  nth: 1,
  of: 1,
  page: "https://jobs.example.com/apply",
};
const folderOf = (folder: string, id = APPLICATION) => join(folder, "attachments", String(id));

void test("a message put aside is there after a restart, the newest first, and in its own application", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await readStash(folder, APPLICATION, asItIs), []);
    await putAside(folder, APPLICATION, { text: "Lead with the maps.", fields: [] }, asItIs);
    const both = await putAside(folder, APPLICATION, { text: "", fields: [FIELD] }, asItIs);
    assert.deepEqual(
      both.map(({ text, fields }) => ({ text, fields })),
      [
        { text: "", fields: [FIELD] },
        { text: "Lead with the maps.", fields: [] },
      ],
    );
    assert.deepEqual(await readStash(folder, APPLICATION, asItIs), both);
    assert.deepEqual(await readStash(folder, APPLICATION + 1, asItIs), []);
    const [name = "", ...others] = readdirSync(folderOf(folder));
    assert.deepEqual(others, []);
    const { mode } = statSync(join(folderOf(folder), name));
    assert.equal(mode & 0o777, keptMode(PRIVATE_FILE_MODE));
  }));

void test("a message taken back leaves the others, and the last one leaves no file with its words", () =>
  inFolder(async (folder) => {
    await putAside(folder, APPLICATION, { text: "One.", fields: [] }, asItIs);
    const [two, one] = await putAside(folder, APPLICATION, { text: "Two.", fields: [] }, asItIs);
    assert.ok(one !== undefined && two !== undefined);
    assert.deepEqual(await dropStashed(folder, APPLICATION, one.id, asItIs), [two]);
    // One that is gone already is no failure, as a second press of the same button.
    assert.deepEqual(await dropStashed(folder, APPLICATION, one.id, asItIs), [two]);
    // A write that a crash cut short holds words the person takes out here too.
    writeFileSync(join(folderOf(folder), "stash.json.part"), '[{"text":"Two."');
    assert.deepEqual(await dropStashed(folder, APPLICATION, two.id, asItIs), []);
    assert.deepEqual(readdirSync(folderOf(folder)), []);
  }));

void test("a full stash refuses one more and drops none", () =>
  inFolder(async (folder) => {
    for (let at = 0; at < STASH_MOST; at += 1)
      await putAside(folder, APPLICATION, { text: `Message ${at}`, fields: [] }, asItIs);
    const full = await readStash(folder, APPLICATION, asItIs);
    await assert.rejects(putAside(folder, APPLICATION, { text: "One more", fields: [] }, asItIs), {
      message: "The stash is full",
    });
    const held = await readStash(folder, APPLICATION, asItIs);
    assert.deepEqual(held, full);
    assert.equal(held.length, STASH_MOST);
    assert.equal(held.at(-1)?.text, "Message 0");
  }));

void test("a file it cannot read is never written over", () =>
  inFolder(async (folder) => {
    mkdirSync(folderOf(folder), { recursive: true });
    const file = join(folderOf(folder), "stash.json");
    writeFileSync(file, '[{"id":1}]');
    await assert.rejects(readStash(folder, APPLICATION, asItIs));
    await assert.rejects(putAside(folder, APPLICATION, { text: "One.", fields: [] }, asItIs));
    assert.equal(readFileSync(file, "utf8"), '[{"id":1}]');
  }));

void test("a message whose time is no date is refused, since the list could not say when", () =>
  inFolder(async (folder) => {
    await putAside(folder, APPLICATION, { text: "One.", fields: [] }, asItIs);
    const file = join(folderOf(folder), "stash.json");
    const text = readFileSync(file, "utf8");
    writeFileSync(file, text.replace(/"at":"[^"]+"/, '"at":"yesterday"'));
    await assert.rejects(readStash(folder, APPLICATION, asItIs));
  }));

void test("a message is never written through a link that stands for the application's folder", () =>
  inFolder(async (folder) => {
    const elsewhere = join(folder, "elsewhere");
    mkdirSync(elsewhere);
    mkdirSync(join(folder, "attachments"));
    symlinkSync(elsewhere, folderOf(folder), "junction");
    await assert.rejects(
      putAside(folder, APPLICATION, { text: "One.", fields: [] }, asItIs),
      /is a link/,
    );
    assert.deepEqual(readdirSync(elsewhere), []);
  }));

void test("nothing is deleted through a link that stands for the application's folder", () =>
  inFolder(async (folder) => {
    const elsewhere = join(folder, "elsewhere");
    mkdirSync(elsewhere);
    writeFileSync(join(elsewhere, "stash.json.part"), "Another's words");
    mkdirSync(join(folder, "attachments"));
    symlinkSync(elsewhere, folderOf(folder), "junction");
    await assert.rejects(dropStashed(folder, APPLICATION, "gone", asItIs), /is a link/);
    assert.deepEqual(readdirSync(elsewhere), ["stash.json.part"]);
  }));

void test("taking out a message where nothing was ever put aside makes no folder", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await dropStashed(folder, APPLICATION, "gone", asItIs), []);
    assert.equal(existsSync(join(folder, "attachments")), false);
    mkdirSync(join(folder, "attachments"));
    assert.deepEqual(await dropStashed(folder, APPLICATION, "gone", asItIs), []);
    assert.equal(existsSync(folderOf(folder)), false);
  }));

void test("a deleted application takes its messages put aside with it", () =>
  inFolder(async (folder) => {
    const id = await approved(folder);
    await putAside(folder, id, { text: "Lead with the maps.", fields: [] }, asItIs);
    await inStore(folder, deleteApplication(folder, id, deletedIn(join(folder, "bin"), id)));
    assert.equal(existsSync(folderOf(folder, id)), false);
    assert.deepEqual(await readStash(folder, id, asItIs), []);
  }));
