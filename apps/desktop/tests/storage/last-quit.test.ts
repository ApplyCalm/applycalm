// What the last quit left in the `downloading` folder, and the forms it left held, settled as the app
// starts, on a real workspace.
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
  rmdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { noteHeld } from "@applycalm/core/held-forms";
import { HELD_JOURNAL, heldJournal } from "../../src/main/held-journal.ts";
import { settleLastQuit } from "../../src/main/last-quit.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { LIMITS, setUp } from "./downloads-setup.ts";
import { form, heldNote, lines, SITE } from "./held-setup.ts";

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
const settledOf = async (
  run: { readonly opened: Workspace; readonly folder: string },
  journal = heldJournal(run.folder),
): Promise<readonly unknown[]> => {
  const failures: unknown[] = [];
  await settleLastQuit({
    workspace: run.opened,
    folder: run.folder,
    journal,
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
    const failures = await settledOf(run);
    assert.equal(failures.length, 1);
    assert.match(String(failures[0]), /EACCES/);
  } finally {
    if (existsSync(locked)) chmodSync(locked, 0o700);
    run.close();
  }
});

const OTHER = "9a1b";
const UNSURE = "held-unsure.json";
const unsent = (id: string) => [
  { kind: "heldEnded", form: id, sent: false },
  { kind: "pageClosed" },
];
const letGo = { kind: "heldLetGo", form: "4f0c" };
const cutOff = { kind: "ended", reason: "stopped", cutOff: "agent" };

/** A run at work whose page sent the form `4f0c`, which waits for Send it as the app stops. */
async function holding() {
  const lined = await lines((id) => id);
  const { application, folder, workspace: opened } = lined;
  lined.held.watch.held(form("4f0c"), undefined);
  await lined.untilTold(1);
  /** A page sends one more form, in the run there is. */
  const sends = (id: string) => opened(noteHeld(application, { form: id, site: SITE }));
  return {
    ...lined,
    opened,
    journal: join(folder, HELD_JOURNAL),
    unsure: join(folder, UNSURE),
    sends,
  };
}

void test("a form that waited for Send it as the app stopped has ended unsent at the next start", async () => {
  const run = await holding();
  for (let starts = 0; starts < 2; starts += 1) assert.deepEqual(await settledOf(run), []);
  assert.deepEqual(await run.notes(), [heldNote("4f0c"), ...unsent("4f0c"), cutOff]);
  assert.equal(existsSync(run.unsure), false);
});

void test("a form the person sent, whose press the database refused, never ends unsent", async () => {
  const run = await holding();
  run.refusing.writes = 1;
  await run.held.watch.letGo(form("4f0c"));
  assert.equal(existsSync(run.journal), true);
  assert.deepEqual(await settledOf(run), []);
  assert.deepEqual(await run.notes(), [heldNote("4f0c"), cutOff, letGo]);
});

for (const [what, name, plant] of [
  ["notes that is no list", HELD_JOURNAL, (file: string) => writeFileSync(file, "not a list")],
  ["notes of another build", HELD_JOURNAL, (file: string) => writeFileSync(file, '[{"kind":"x"}]')],
  ["notes behind a dead link", HELD_JOURNAL, (file: string) => symlinkSync(`${file}.gone`, file)],
  ["unsure forms that is no list", UNSURE, (file: string) => writeFileSync(file, "{")],
] as const)
  void test(`a file of ${what} leaves the forms open then unsure for good, and no later one`, async () => {
    const run = await holding();
    plant(join(run.folder, name));
    assert.equal((await settledOf(run)).length, 1);
    await run.sends(OTHER);
    for (let starts = 0; starts < 2; starts += 1) assert.deepEqual(await settledOf(run), []);
    const notes = [heldNote("4f0c"), cutOff, heldNote(OTHER), ...unsent(OTHER)];
    assert.deepEqual(await run.notes(), notes);
  });

void test("no start ends the form of a note the database refuses, and each start tries that note again", async () => {
  const run = await holding();
  await run.sends(OTHER);
  // No run has this number, so the note can't be kept.
  const note = { form: "4f0c", site: SITE, at: "2026-12-22T10:00:00.000Z", run: 9_999 };
  writeFileSync(
    run.journal,
    JSON.stringify([{ kind: "held", application: run.application, note }]),
  );
  for (let starts = 0; starts < 2; starts += 1) assert.equal((await settledOf(run)).length, 1);
  assert.equal(existsSync(run.unsure), false);
  const notes = [heldNote("4f0c"), heldNote(OTHER), ...unsent(OTHER), cutOff];
  assert.deepEqual(await run.notes(), notes);
});

void test("no form ends while the list of the unsure ones can't be written, and the start goes on", async () => {
  const run = await holding();
  writeFileSync(run.journal, "not a list");
  mkdirSync(`${run.unsure}.new`);
  const journal = heldJournal(run.folder);
  assert.equal((await settledOf(run, journal)).length, 2);
  // Nor does a note of this run take the place of the one nobody could read.
  assert.throws(() => journal.write([]));
  assert.equal(readFileSync(run.journal, "utf8"), "not a list");
  rmdirSync(`${run.unsure}.new`);
  await run.sends(OTHER);
  assert.equal((await settledOf(run)).length, 1);
  assert.deepEqual(await run.notes(), [heldNote("4f0c"), cutOff, heldNote(OTHER)]);
});
