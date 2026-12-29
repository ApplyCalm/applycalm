// What the last quit left in the `downloading` folder, settled as the app starts, on a real workspace.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { heldJournal } from "../../src/main/held-journal.ts";
import { settleLastQuit } from "../../src/main/last-quit.ts";
import { LIMITS, setUp } from "./downloads-setup.ts";

void test("a folder nobody can read holds back no start, and the file in it waits for the next one", async () => {
  const run = await setUp(LIMITS);
  const at = join(run.folder, "downloading", "whole", String(run.application));
  const [locked, open] = [join(at, "a-locked"), join(at, "b-open")];
  try {
    for (const [own, name] of [
      [locked, "offer.pdf"],
      [open, "terms.pdf"],
    ] as const) {
      mkdirSync(own, { recursive: true });
      writeFileSync(join(own, name), name);
    }
    // What a delete set aside as the app closed, and a download that never came whole.
    const half = join(run.folder, "downloading", "half");
    const aside = join(run.folder, "downloading", "deleted-77", "resume.pdf");
    mkdirSync(dirname(aside), { recursive: true });
    for (const file of [half, aside]) writeFileSync(file, "x");
    chmodSync(locked, 0o000);
    const failures: unknown[] = [];
    const failed = (error: unknown) => void failures.push(error);
    const settles = () =>
      settleLastQuit({
        workspace: run.opened,
        folder: run.folder,
        journal: heldJournal(run.folder),
        failed,
      });
    await settles();
    assert.equal(failures.length, 1);
    assert.match(String(failures[0]), /EACCES/);
    const kept = async () => (await run.noted(0)).map(({ file }) => file);
    assert.deepEqual(await kept(), ["terms.pdf"]);
    assert.deepEqual(readdirSync(join(run.folder, "downloading")), ["whole"]);
    chmodSync(locked, 0o700);
    assert.equal(readFileSync(join(locked, "offer.pdf"), "utf8"), "offer.pdf");
    await settles();
    assert.deepEqual(await kept(), ["offer.pdf", "terms.pdf"]);
    assert.equal(failures.length, 1);
    assert.equal(existsSync(join(run.folder, "downloading")), false);
  } finally {
    if (existsSync(locked)) chmodSync(locked, 0o700);
    run.close();
  }
});

/** Settles the last quit of `run`, and answers what could not be settled. */
const settledOf = async (run: Awaited<ReturnType<typeof setUp>>): Promise<readonly unknown[]> => {
  const failures: unknown[] = [];
  await settleLastQuit({
    workspace: run.opened,
    folder: run.folder,
    journal: heldJournal(run.folder),
    failed: (error) => failures.push(error),
  });
  return failures;
};

void test("a folder for downloads that leads elsewhere goes, and the files there stay", async () => {
  const run = await setUp(LIMITS);
  const outside = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-outside-")));
  const downloading = join(run.folder, "downloading");
  try {
    mkdirSync(join(outside, "nested"));
    for (const name of ["notes.txt", join("nested", "deep.txt")])
      writeFileSync(join(outside, name), "A file of the person's.");
    symlinkSync(outside, downloading);
    assert.deepEqual(await settledOf(run), []);
    assert.equal(lstatSync(downloading, { throwIfNoEntry: false }), undefined);
    mkdirSync(downloading);
    symlinkSync(outside, join(downloading, "whole"));
    symlinkSync(outside, join(downloading, "half"));
    assert.deepEqual(await settledOf(run), []);
    assert.equal(existsSync(downloading), false);
    assert.deepEqual(readdirSync(outside), ["nested", "notes.txt"]);
    assert.deepEqual(readdirSync(join(outside, "nested")), ["deep.txt"]);
  } finally {
    run.close();
    rmSync(outside, { recursive: true, force: true });
  }
});

void test("what cannot be read or removed keeps no file of a deleted application", async () => {
  const run = await setUp(LIMITS);
  const downloading = join(run.folder, "downloading");
  const whole = join(downloading, "whole");
  const unread = join(whole, String(run.application), "locked");
  const aside = join(downloading, "deleted-77", "locked");
  const theirs = join(whole, String(run.application + 1), "own");
  try {
    for (const own of [unread, aside, theirs]) {
      mkdirSync(own, { recursive: true });
      writeFileSync(join(own, "resume.pdf"), "x");
    }
    for (const own of [unread, aside]) chmodSync(own, 0o000);
    assert.equal((await settledOf(run)).length, 2);
    assert.deepEqual(readdirSync(whole), [String(run.application)]);
    chmodSync(unread, 0o700);
    assert.equal((await settledOf(run)).length, 1);
    assert.deepEqual(readdirSync(downloading), ["deleted-77"]);
  } finally {
    for (const own of [unread, aside]) if (existsSync(own)) chmodSync(own, 0o700);
    run.close();
  }
});

void test("a folder of a deleted application that cannot be removed holds back no start either", async () => {
  const run = await setUp(LIMITS);
  const locked = join(run.folder, "downloading", "whole", String(run.application + 1), "locked");
  try {
    mkdirSync(locked, { recursive: true });
    writeFileSync(join(locked, "offer.pdf"), "offer");
    chmodSync(locked, 0o000);
    const failures: unknown[] = [];
    await settleLastQuit({
      workspace: run.opened,
      folder: run.folder,
      journal: heldJournal(run.folder),
      failed: (error) => failures.push(error),
    });
    assert.equal(failures.length, 1);
    assert.match(String(failures[0]), /EACCES/);
  } finally {
    if (existsSync(locked)) chmodSync(locked, 0o700);
    run.close();
  }
});
