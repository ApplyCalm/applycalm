// An empty workspace in place of a damaged one, on real folders and SQLite (ARCHITECTURE §9).
import assert from "node:assert/strict";
import fs, {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { DATABASE_FILE } from "@applycalm/core/storage";
import {
  damagedAside,
  keptDamaged,
  moveDamagedAside,
  putDamagedAway,
  RECORD,
} from "../../src/main/empty-start.ts";
import { heldJournal } from "../../src/main/held-journal.ts";
import { settleLastQuit } from "../../src/main/last-quit.ts";
import {
  stageBackup,
  workspaceFolder,
  workspaceTrouble,
} from "../../src/main/workspace-restore.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";
import { exported, links, patched, posting, TIME } from "./restore-setup.ts";

const root = testFolder("empty-start");
const DAMAGED = "damaged ".repeat(1024);

// Made-up data only (AGENTS.md, rule 8).
const IN_WORKSPACE: Readonly<Record<string, string>> = {
  [DATABASE_FILE]: DAMAGED,
  [`${DATABASE_FILE}-wal`]: "its latest writes",
  [`${DATABASE_FILE}-shm`]: "its index",
  "held-notes.json": "[]",
  "held-unsure.json": "[]",
  "cvs/1/rana.pdf": "a CV",
  "attachments/1/1.png": "a picture",
  "applications/2026-12-20-orchard-lane/job.md": "a posting",
  "downloading/half": "a download",
};
const BESIDE: Readonly<Record<string, string>> = {
  "settings.json": "{}",
  "phone-access.key": "a key",
  "outside-agents.json": "{}",
  "codex-accounts/one/auth.json": "a sign-in",
  "Partitions/applycalm-browser/Cookies": "a sign-in",
};
const allFiles = Object.keys(IN_WORKSPACE).length + Object.keys(BESIDE).length;

function write(folder: string, files: Readonly<Record<string, string>>): void {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
}

/** Every file under `folder` with what it holds. */
const filesIn = (folder: string): Record<string, string> =>
  Object.fromEntries(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((file) => [
        file.slice(folder.length + 1).replaceAll("\\", "/"),
        readFileSync(file, "utf8"),
      ]),
  );

/** A data folder whose workspace is damaged, with what the computer keeps beside it. */
function damaged(): string {
  const data = mkdtempSync(join(root, "data-"));
  write(join(data, "workspace"), IN_WORKSPACE);
  write(data, BESIDE);
  return data;
}

type Rename = typeof fs.promises.rename;

/** Runs `body` while `stand` takes the place of the system's rename, which it gets. */
const renaming = (stand: (real: Rename) => Rename, body: () => Promise<void>) =>
  patched(() => {
    const { rename } = fs.promises;
    fs.promises.rename = stand(rename);
    return () => void (fs.promises.rename = rename);
  }, body);

/** Runs `body` while the system refuses to delete `file`. */
const unremoved = (file: string, body: () => Promise<void>) =>
  patched(() => {
    const { unlinkSync } = fs;
    fs.unlinkSync = (path) => {
      if (path === file) throw Object.assign(new Error("EPERM"), { code: "EPERM" });
      unlinkSync(path);
    };
    return () => void (fs.unlinkSync = unlinkSync);
  }, body);

void test("a damaged workspace moves aside whole, and an empty one opens in its place", async () => {
  const data = damaged();
  assert.equal(await workspaceTrouble(data), "damaged");
  const aside = damagedAside(data, TIME);
  assert.equal(aside, join(data, `workspace-damaged-${TIME}`));
  await moveDamagedAside(data, aside, assert.ifError);
  assert.deepEqual(filesIn(aside), IN_WORKSPACE);
  assert.deepEqual(
    readdirSync(data).toSorted(),
    [
      "Partitions",
      "codex-accounts",
      RECORD,
      "outside-agents.json",
      "phone-access.key",
      "settings.json",
      `workspace-damaged-${TIME}`,
    ].toSorted(),
  );
  const workspace = openWorkspace(await workspaceFolder(data));
  assert.deepEqual(await workspace(listApplications), []);
  // Nothing of the old one came along, and nothing beside the two changed.
  assert.deepEqual(
    readdirSync(join(data, "workspace")).filter((name) => !name.startsWith(DATABASE_FILE)),
    [],
  );
  assert.deepEqual(filesIn(aside), IN_WORKSPACE);
  for (const [name, text] of Object.entries(BESIDE))
    assert.equal(readFileSync(join(data, name), "utf8"), text);
});

// Windows takes no reading away by a file's mode.
if (process.platform !== "win32")
  void test("a workspace the computer keeps the app from reading is not called damaged", async () => {
    const data = damaged();
    const database = join(data, "workspace", DATABASE_FILE);
    try {
      chmodSync(database, 0o000);
      assert.equal(await workspaceTrouble(data), undefined);
      chmodSync(database, 0o600);
      // A data folder that takes no copy to look at is no fault of the workspace either.
      chmodSync(data, 0o500);
      assert.equal(await workspaceTrouble(data), undefined);
    } finally {
      chmodSync(data, 0o700);
      chmodSync(database, 0o600);
    }
    assert.equal(await workspaceTrouble(data), "damaged");
  });

void test("a move that fails leaves the workspace in its place, whole, and can be tried again", async () => {
  const data = damaged();
  const before = filesIn(data);
  const aside = damagedAside(data, TIME);
  write(aside, { "someone-elses": "a file" });
  await assert.rejects(moveDamagedAside(data, aside, assert.ifError));
  rmSync(aside, { recursive: true });
  assert.deepEqual(filesIn(data), before);
  assert.equal(await keptDamaged(data), undefined);
  await moveDamagedAside(data, aside, assert.ifError);
  assert.deepEqual(filesIn(aside), IN_WORKSPACE);
});

void test("a move that fails puts the note of an older kept workspace back", async () => {
  const data = damaged();
  const first = damagedAside(data, TIME);
  await moveDamagedAside(data, first, assert.ifError);
  await putDamagedAway(data);
  const note = readFileSync(join(data, RECORD), "utf8");
  // The workspace is out of reach, so it can't move.
  await assert.rejects(moveDamagedAside(data, damagedAside(data, TIME), assert.ifError));
  assert.equal(readFileSync(join(data, RECORD), "utf8"), note);
  assert.deepEqual(await keptDamaged(data), { folder: first, seen: true });
});

void test("the note names the folder before the workspace moves there", async () => {
  const data = damaged();
  const aside = damagedAside(data, TIME);
  const noted: string[] = [];
  const looks =
    (rename: Rename): Rename =>
    (from, to) => {
      if (to === aside) noted.push(readFileSync(join(data, RECORD), "utf8"));
      return rename(from, to);
    };
  await renaming(looks, () => moveDamagedAside(data, aside, assert.ifError));
  assert.deepEqual(noted, [JSON.stringify({ folder: basename(aside), seen: false })]);
});

void test("nothing moves while the note of it can't take its place", async () => {
  const data = damaged();
  // A folder in its place, which no file replaces.
  write(join(data, RECORD), { "someone-elses": "a file" });
  const before = filesIn(data);
  await assert.rejects(moveDamagedAside(data, damagedAside(data, TIME), assert.ifError));
  assert.deepEqual(filesIn(data), before);
});

void test("a name that is taken is never used again", async () => {
  const data = damaged();
  await moveDamagedAside(data, damagedAside(data, TIME), assert.ifError);
  write(join(data, "workspace"), { [DATABASE_FILE]: DAMAGED });
  const second = damagedAside(data, TIME);
  assert.equal(second, join(data, `workspace-damaged-${TIME}-2`));
  await moveDamagedAside(data, second, assert.ifError);
  assert.deepEqual(filesIn(join(data, `workspace-damaged-${TIME}`)), IN_WORKSPACE);
  assert.deepEqual(filesIn(second), { [DATABASE_FILE]: DAMAGED });
});

void test("the database the failed start had open is closed before it moves, with its last writes", async () => {
  const data = mkdtempSync(join(root, "open-"));
  const workspace = openWorkspace(join(data, "workspace"));
  await workspace(addApplication(posting("first")));
  const aside = damagedAside(data, TIME);
  await moveDamagedAside(data, aside, assert.ifError);
  // Work the start left under way can't write to the workspace any more, and makes no new one.
  await assert.rejects(workspace(listApplications));
  assert.deepEqual(readdirSync(data).toSorted(), [RECORD, `workspace-damaged-${TIME}`]);
  assert.deepEqual(await links(openWorkspace(aside)), ["https://jobs.example.com/first"]);
});

void test("the app names the workspace kept last until the person deletes it, and keeps that they read it", async () => {
  const data = damaged();
  assert.equal(await keptDamaged(data), undefined);
  // Nothing is kept, so there is nothing to put away.
  await putDamagedAway(data);
  assert.equal(Object.keys(filesIn(data)).length, allFiles);
  const first = damagedAside(data, "20270102-090000");
  await moveDamagedAside(data, first, assert.ifError);
  assert.deepEqual(await keptDamaged(data), { folder: first, seen: false });
  await putDamagedAway(data);
  assert.deepEqual(await keptDamaged(data), { folder: first, seen: true });
  assert.deepEqual(filesIn(first), IN_WORKSPACE);
  // One kept later is new to the person, though the clock was set back a year meanwhile.
  write(join(data, "workspace"), IN_WORKSPACE);
  const second = damagedAside(data, "20260102-090000");
  await moveDamagedAside(data, second, assert.ifError);
  assert.deepEqual(await keptDamaged(data), { folder: second, seen: false });
  rmSync(second, { recursive: true });
  // The older one was put away, so it does not come back in its place.
  assert.equal(await keptDamaged(data), undefined);
});

void test("presses of Dismiss at once put the notice away as one does", async () => {
  const data = damaged();
  const aside = damagedAside(data, TIME);
  await moveDamagedAside(data, aside, assert.ifError);
  await Promise.all(Array.from({ length: 5 }, () => putDamagedAway(data)));
  assert.deepEqual(await keptDamaged(data), { folder: aside, seen: true });
  assert.equal(existsSync(join(data, `${RECORD}.next`)), false);
});

void test("Dismiss waits a moment for a program that holds the note", async () => {
  const data = damaged();
  const aside = damagedAside(data, TIME);
  await moveDamagedAside(data, aside, assert.ifError);
  let tries = 0;
  const heldAtFirst =
    (rename: Rename): Rename =>
    (from, to) => {
      tries += 1;
      const held = Object.assign(new Error("EPERM"), { code: "EPERM" });
      return tries < 3 ? Promise.reject(held) : rename(from, to);
    };
  await renaming(heldAtFirst, () => putDamagedAway(data));
  assert.equal(tries, 3);
  assert.deepEqual(await keptDamaged(data), { folder: aside, seen: true });
});

void test("no file or link is taken for a kept workspace by its name alone", async () => {
  const data = damaged();
  const aside = damagedAside(data, TIME);
  await moveDamagedAside(data, aside, assert.ifError);
  const later = (day: string) => join(data, `workspace-damaged-202701${day}-090000`);
  writeFileSync(later("03"), "a file");
  symlinkSync(join(data, "Partitions"), later("04"), "junction");
  rmSync(join(data, RECORD));
  assert.deepEqual(await keptDamaged(data), { folder: aside, seen: false });
  writeFileSync(join(data, RECORD), JSON.stringify({ folder: basename(later("03")), seen: false }));
  assert.equal(await keptDamaged(data), undefined);
});

void test("a workspace the person keeps elsewhere behind a link is named after the move too", async () => {
  const data = damaged();
  const elsewhere = join(data, "elsewhere");
  renameSync(join(data, "workspace"), elsewhere);
  symlinkSync(elsewhere, join(data, "workspace"), "junction");
  const aside = damagedAside(data, TIME);
  await moveDamagedAside(data, aside, assert.ifError);
  assert.deepEqual(await keptDamaged(data), { folder: aside, seen: false });
  assert.equal(readFileSync(join(aside, DATABASE_FILE), "utf8"), DAMAGED);
});

void test("the record of the kept workspace is replaced, never written through a link", async () => {
  const data = damaged();
  const other = join(data, "settings.json");
  for (const name of [RECORD, `${RECORD}.next`]) symlinkSync(other, join(data, name));
  const aside = damagedAside(data, TIME);
  await moveDamagedAside(data, aside, assert.ifError);
  assert.equal(readFileSync(other, "utf8"), BESIDE["settings.json"]);
  assert.equal(lstatSync(join(data, RECORD)).isFile(), true);
  assert.deepEqual(await keptDamaged(data), { folder: aside, seen: false });
});

void test("with a record nobody can read, the app still tells of the workspace it keeps", async () => {
  const data = damaged();
  const aside = damagedAside(data, TIME);
  await moveDamagedAside(data, aside, assert.ifError);
  for (const text of ["", "{}", JSON.stringify({ folder: "../elsewhere", seen: true })]) {
    writeFileSync(join(data, RECORD), text);
    assert.deepEqual(await keptDamaged(data), { folder: aside, seen: false }, text);
  }
});

void test("a restore that worked puts the notice away, and one that did not leaves it", async () => {
  const { data, folder, copy } = await exported();
  const aside = damagedAside(data, TIME);
  await moveDamagedAside(data, aside, assert.ifError);
  const settlesIn = (place: string) =>
    settleLastQuit({
      workspace: openWorkspace(place),
      folder,
      journal: heldJournal(folder),
      failed: assert.ifError,
    });
  const settles = async () => settlesIn(await workspaceFolder(data));
  await settles();
  assert.deepEqual(await keptDamaged(data), { folder: aside, seen: false });
  await stageBackup(data, copy, TIME);
  await workspaceFolder(data);
  // The start ended before it got through the restored one, so the next goes back to the empty one.
  await settles();
  assert.deepEqual(await keptDamaged(data), { folder: aside, seen: false });
  await stageBackup(data, copy, TIME);
  await workspaceFolder(data);
  // While the restore can still be undone, the notice stays.
  await unremoved(join(data, "workspace-restore-tried"), () =>
    assert.rejects(settlesIn(folder), AggregateError),
  );
  assert.deepEqual(await keptDamaged(data), { folder: aside, seen: false });
  await settlesIn(folder);
  assert.deepEqual(await keptDamaged(data), { folder: aside, seen: true });
});
