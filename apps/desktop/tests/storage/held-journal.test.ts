import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { HELD_JOURNAL, heldJournal } from "../../src/main/held-journal.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { form, heldNote, interruptedPress, lines } from "./held-setup.ts";

/** Starts the app again on `folder`, as last-quit.ts does, and gives what it reports. */
async function startAgain(folder: string) {
  const reported: string[] = [];
  await heldJournal(folder).replay(openWorkspace(folder), (error) => reported.push(String(error)));
  return reported;
}

/** A form the person sent with Send it, whose site has not answered yet. */
async function released() {
  const lined = await lines((id) => id);
  const { application, held, untilTold } = lined;
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  await held.send(application, "4f0c");
  const file = join(lined.folder, HELD_JOURNAL);
  return { ...lined, file };
}

const sent = { kind: "heldEnded", form: "4f0c", sent: true };
const letGo = { kind: "heldLetGo", form: "4f0c" };

void test("an answer the last save of a Quit could not keep is kept at the next start", async () => {
  const { folder, held, refusing, retries, notes, file } = await released();
  refusing.writes = Infinity;
  held.watch.ended(form("4f0c"), "sent");
  const quitting = held.quit();
  await setImmediate();
  retries.shift()?.();
  await quitting;
  assert.deepEqual((await notes()).at(-1), letGo);
  assert.deepEqual(await startAgain(folder), []);
  assert.deepEqual(await notes(), [heldNote("4f0c"), letGo, sent]);
  assert.equal(existsSync(file), false);
  assert.deepEqual(await startAgain(folder), []);
  assert.equal((await notes()).length, 3);
});

void test("an answer that comes as the window closes is in the file before the call returns", async () => {
  const { folder, held, notes, untilTold, told, file } = await released();
  await held.quit();
  const before = told.length;
  held.watch.ended(form("4f0c"), "sent");
  assert.equal(existsSync(file), true);
  // The app may end just after the database has the note and before the file goes.
  const kept = join(folder, "kept.json");
  copyFileSync(file, kept);
  await untilTold(before + 1);
  assert.equal(existsSync(file), false);
  copyFileSync(kept, file);
  assert.deepEqual(await startAgain(folder), []);
  assert.deepEqual(await notes(), [heldNote("4f0c"), letGo, sent]);
});

void test("a crash keeps an answer the database refused, with no Quit", async () => {
  const { folder, held, refusing, notes, untilTold, told } = await released();
  refusing.writes = 1;
  const before = told.length;
  held.watch.ended(form("4f0c"), "noAnswer");
  await untilTold(before + 1);
  assert.deepEqual(await startAgain(folder), []);
  assert.deepEqual((await notes()).at(-1), { ...sent, sent: false, noAnswer: true });
});

void test("a crash keeps the note of the person's own press, which the database refused", async () => {
  const { folder, held, refusing, notes, untilTold } = await lines((id) => id);
  const file = join(folder, HELD_JOURNAL);
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  refusing.writes = 1;
  await held.watch.letGo(form("4f0c"));
  const kept = readFileSync(file);
  assert.deepEqual(await startAgain(folder), []);
  assert.deepEqual(await notes(), [heldNote("4f0c"), letGo]);
  // The app may end after the database has the note and before the file goes.
  writeFileSync(file, kept);
  assert.deepEqual(await startAgain(folder), []);
  assert.deepEqual(await notes(), [heldNote("4f0c"), letGo]);
});

void test("a hold and its end the database refused come back in their order, on their run", async () => {
  const { folder, held, refusing, notes, untilTold } = await lines((id) => id);
  held.watch.held(form("9a1b"), undefined);
  await untilTold(1);
  refusing.writes = Infinity;
  held.watch.held(form("4f0c"), "9a1b");
  held.watch.ended(form("4f0c"), "unsent");
  await untilTold(3);
  assert.deepEqual(await startAgain(folder), []);
  assert.deepEqual(await notes(), [heldNote("4f0c"), { ...sent, sent: false }]);
});

void test("a form whose Send it never left says so after a Quit that could not save", async () => {
  const { folder, held, retries, notes, first } = await interruptedPress("scheduled");
  const quitting = held.quit();
  await setImmediate();
  retries.shift()?.();
  await quitting;
  assert.deepEqual((await notes()).at(-1), { kind: "heldLetGo", form: first.id });
  assert.deepEqual(await startAgain(folder), []);
  assert.deepEqual(await notes(), [heldNote(first.id)]);
});

void test("a press taken back before leaves a later Send it's note, though the file still names it", async () => {
  const { folder, application, held, refusing, retries, notes, first, using, untilTold, told } =
    await interruptedPress("scheduled");
  const file = join(folder, HELD_JOURNAL);
  const stale = readFileSync(file);
  refusing.writes = 0;
  const before = told.length;
  retries.shift()?.();
  await untilTold(before + 1);
  assert.deepEqual(await notes(), [heldNote(first.id)]);
  delete using.by;
  await held.send(application, first.id);
  assert.deepEqual((await notes()).at(-1), { kind: "heldLetGo", form: first.id });
  // The full disk kept the file from being written again, and then the app ended.
  writeFileSync(file, stale);
  assert.deepEqual(await startAgain(folder), []);
  assert.deepEqual((await notes()).at(-1), { kind: "heldLetGo", form: first.id });
});

void test("the notes of an application removed since are left out, and the rest are kept", async () => {
  const { folder, application, notes, file } = await released();
  const at = "2026-12-22T10:00:00.000Z";
  const ended = (of: number) => ({
    kind: "ended",
    application: of,
    note: { form: "4f0c", sent: true, at },
  });
  writeFileSync(file, JSON.stringify([ended(9_999), ended(application)]));
  assert.deepEqual(await startAgain(folder), []);
  assert.deepEqual((await notes()).at(-1), sent);
  assert.equal(existsSync(file), false);
});

void test("a note the database refuses at the start is reported and stays in the file", async () => {
  const { folder, application, notes, file } = await released();
  const at = "2026-12-22T10:00:00.000Z";
  const lost = {
    kind: "held",
    application,
    note: { form: "9a1b", site: "a.example", at, run: 9_999 },
  };
  const ended = { kind: "ended", application, note: { form: "4f0c", sent: true, at } };
  writeFileSync(file, JSON.stringify([lost, ended]));
  assert.equal((await startAgain(folder)).length, 1);
  assert.deepEqual((await notes()).at(-1), sent);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), [lost]);
});

void test("a start with every note refused leaves the file alone, as the disk may be full", async () => {
  const { folder, application, file } = await released();
  const at = "2026-12-22T10:00:00.000Z";
  const note = { form: "9a1b", site: "a.example", at, run: 9_999 };
  const lost = JSON.stringify([{ kind: "held", application, note }]);
  writeFileSync(file, lost);
  // Nothing can be written where the fresh file would go.
  mkdirSync(`${file}.new`);
  assert.equal((await startAgain(folder)).length, 1);
  assert.equal(readFileSync(file, "utf8"), lost);
});

void test("a start that cannot write the file again reports it and goes on", async () => {
  const { folder, application, notes, file } = await released();
  const at = "2026-12-22T10:00:00.000Z";
  const note = { form: "9a1b", site: "a.example", at, run: 9_999 };
  const ended = { kind: "ended", application, note: { form: "4f0c", sent: true, at } };
  writeFileSync(file, JSON.stringify([{ kind: "held", application, note }, ended]));
  mkdirSync(`${file}.new`);
  assert.equal((await startAgain(folder)).length, 2);
  assert.deepEqual((await notes()).at(-1), sent);
});

void test("a note of this run stands behind one the database refused, and never takes its place", async () => {
  const { folder, application, file } = await released();
  const at = "2026-12-22T10:00:00.000Z";
  const note = { form: "9a1b", site: "a.example", at, run: 9_999 };
  const lost = { kind: "held", application, note } as const;
  const ended = { kind: "ended", application, note: { form: "4f0c", sent: true, at } } as const;
  writeFileSync(file, JSON.stringify([lost]));
  const journal = heldJournal(folder);
  await journal.replay(openWorkspace(folder), () => undefined);
  const inFile = (): unknown => JSON.parse(readFileSync(file, "utf8"));
  journal.write([ended]);
  assert.deepEqual(inFile(), [lost, ended]);
  journal.write([]);
  assert.deepEqual(inFile(), [lost]);
});

void test("a record that cannot be read costs none of the others, and its file is set aside", async () => {
  const { folder, application, notes, file } = await released();
  const at = "2026-12-22T10:00:00.000Z";
  const ended = { kind: "ended", application, note: { form: "4f0c", sent: true, at } };
  const text = JSON.stringify([{ kind: "from another build" }, ended]);
  writeFileSync(file, text);
  assert.equal((await startAgain(folder)).length, 1);
  assert.deepEqual((await notes()).at(-1), sent);
  assert.equal(existsSync(file), false);
  assert.equal(readFileSync(join(folder, "held-notes-unread-1.json"), "utf8"), text);
  assert.deepEqual(await startAgain(folder), []);
});

void test("a file that cannot be read is set aside at once, and never written over", async () => {
  const { folder, application, file } = await released();
  const at = "2026-12-22T10:00:00.000Z";
  const record = { kind: "ended", application, note: { form: "4f0c", sent: true, at } } as const;
  for (const text of ["not a list", "nor this"]) {
    writeFileSync(file, text);
    const journal = heldJournal(folder);
    const reported: unknown[] = [];
    await journal.replay(openWorkspace(folder), (error) => reported.push(error));
    assert.deepEqual([reported.length, existsSync(file)], [1, false]);
    journal.write([record]);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), [record]);
    journal.write([]);
    assert.equal(existsSync(file), false);
  }
  const aside = readdirSync(folder).filter((name) => name.startsWith("held-notes-unread"));
  assert.deepEqual(
    aside.toSorted().map((name) => readFileSync(join(folder, name), "utf8")),
    ["not a list", "nor this"],
  );
});

void test("a journal that cannot be written is reported, and the note is still kept", async () => {
  const { held, refusing, retries, notes, untilTold, told, failures, file } = await released();
  mkdirSync(file);
  refusing.writes = 1;
  const before = told.length;
  held.watch.ended(form("4f0c"), "sent");
  await untilTold(before + 1);
  assert.equal(failures.length, 2);
  rmdirSync(file);
  retries.shift()?.();
  await untilTold(before + 2);
  assert.deepEqual((await notes()).at(-1), sent);
});
