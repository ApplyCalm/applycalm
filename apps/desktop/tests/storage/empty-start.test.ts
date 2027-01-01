// An empty workspace in place of a damaged one, on real folders and SQLite (ARCHITECTURE §9).
import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { DATABASE_FILE } from "@applycalm/core/storage";
import {
  damagedAside,
  keptDamaged,
  moveDamagedAside,
  putDamagedAway,
} from "../../src/main/empty-start.ts";
import { workspaceFolder, workspaceTrouble } from "../../src/main/workspace-restore.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";
import { links, posting, TIME } from "./restore-setup.ts";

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

void test("a damaged workspace moves aside whole, and an empty one opens in its place", async () => {
  const data = damaged();
  assert.equal(await workspaceTrouble(data), "damaged");
  const aside = damagedAside(data, TIME);
  assert.equal(aside, join(data, `workspace-damaged-${TIME}`));
  await moveDamagedAside(data, aside);
  assert.deepEqual(filesIn(aside), IN_WORKSPACE);
  assert.deepEqual(
    readdirSync(data).toSorted(),
    [
      "Partitions",
      "codex-accounts",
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

void test("a workspace the computer keeps the app from reading is not called damaged", async () => {
  const data = damaged();
  const database = join(data, "workspace", DATABASE_FILE);
  chmodSync(database, 0o000);
  assert.equal(await workspaceTrouble(data), undefined);
  chmodSync(database, 0o600);
  // A data folder that takes no copy to look at is no fault of the workspace either.
  chmodSync(data, 0o500);
  assert.equal(await workspaceTrouble(data), undefined);
  chmodSync(data, 0o700);
  assert.equal(await workspaceTrouble(data), "damaged");
});

void test("a move that fails leaves the workspace in its place, whole, and can be tried again", async () => {
  const data = damaged();
  const before = filesIn(data);
  const aside = damagedAside(data, TIME);
  write(aside, { "someone-elses": "a file" });
  await assert.rejects(moveDamagedAside(data, aside));
  rmSync(aside, { recursive: true });
  assert.deepEqual(filesIn(data), before);
  assert.equal(await keptDamaged(data), undefined);
  await moveDamagedAside(data, aside);
  assert.deepEqual(filesIn(aside), IN_WORKSPACE);
});

void test("a name that is taken is never used again", async () => {
  const data = damaged();
  await moveDamagedAside(data, damagedAside(data, TIME));
  write(join(data, "workspace"), { [DATABASE_FILE]: DAMAGED });
  const second = damagedAside(data, TIME);
  assert.equal(second, join(data, `workspace-damaged-${TIME}-2`));
  await moveDamagedAside(data, second);
  assert.deepEqual(filesIn(join(data, `workspace-damaged-${TIME}`)), IN_WORKSPACE);
  assert.deepEqual(filesIn(second), { [DATABASE_FILE]: DAMAGED });
});

void test("the database the failed start had open is closed before it moves, with its last writes", async () => {
  const data = mkdtempSync(join(root, "open-"));
  const workspace = openWorkspace(join(data, "workspace"));
  await workspace(addApplication(posting("first")));
  const aside = damagedAside(data, TIME);
  await moveDamagedAside(data, aside);
  // Work the start left under way can't write to the workspace any more, and makes no new one.
  await assert.rejects(workspace(listApplications));
  assert.deepEqual(readdirSync(data), [`workspace-damaged-${TIME}`]);
  assert.deepEqual(await links(openWorkspace(aside)), ["https://jobs.example.com/first"]);
});

void test("the app names the workspace kept last until the person puts it away or deletes it", async () => {
  const data = damaged();
  assert.equal(await keptDamaged(data), undefined);
  // Nothing is kept, so there is nothing to put away.
  await putDamagedAway(data);
  assert.ok(!readdirSync(data).some((name) => name.startsWith("workspace-")));
  const first = damagedAside(data, TIME);
  await moveDamagedAside(data, first);
  assert.equal(await keptDamaged(data), first);
  await putDamagedAway(data);
  assert.equal(await keptDamaged(data), undefined);
  assert.deepEqual(filesIn(first), IN_WORKSPACE);
  // One kept later is new to the person.
  write(join(data, "workspace"), IN_WORKSPACE);
  const second = damagedAside(data, "20270102-090000");
  await moveDamagedAside(data, second);
  assert.equal(await keptDamaged(data), second);
  rmSync(second, { recursive: true });
  assert.equal(await keptDamaged(data), undefined);
});
