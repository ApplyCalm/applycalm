// A copy of a workspace takes the place of the present one (PRD §5), on real folders and SQLite:
// that nothing of the present workspace or of the backup changes before the start, a start cut off
// in the middle, and the way back. workspace-restore-refused.test.ts has the copies that are refused.
import assert from "node:assert/strict";
import fs, {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename, join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { findPhone, listPhones, pairPhone, removePhone } from "@applycalm/core/paired-devices";
import { startRun } from "@applycalm/core/runs";
import { addSearch, listSearches, putInSearch } from "@applycalm/core/searches";
import {
  askInSideChat,
  clearSideChat,
  endSideQuestion,
  sideChatOf,
} from "@applycalm/core/side-chat";
import { backupDatabase, DATABASE_FILE } from "@applycalm/core/storage";
import { listThreadStates } from "@applycalm/core/threads";
import { heldJournal } from "../../src/main/held-journal.ts";
import { settleLastQuit } from "../../src/main/last-quit.ts";
import { exportWorkspace } from "../../src/main/workspace-export.ts";
import {
  asideOf,
  isRestoreTried,
  keepRestored,
  readBackup,
  stageBackup,
  workspaceFolder,
} from "../../src/main/workspace-restore.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { exported, exportOf, links, posting, root, TIME } from "./restore-setup.ts";

const FAILED = `workspace-restore-failed-${TIME}`;

/** Every file under `folder` with its bytes, to show that nothing touched it. */
const bytesIn = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .toSorted()
    .map((file) => [file, readFileSync(file).toString("base64")]);

/** The links of the workspace in `folder`, in the order of their letters. */
const sortedLinks = async (folder: string) =>
  (await links(openWorkspace(folder))).map(String).toSorted();

/** A start that works, up to where it keeps the workspace it opened. */
async function starts(data: string) {
  const folder = await workspaceFolder(data);
  keepRestored(data);
  return folder;
}

/** Runs `body` with a file call of Node's own changed by `change`, which gives the way back. */
async function patched(change: () => () => void, body: () => Promise<void>) {
  const undo = change();
  syncBuiltinESMExports();
  try {
    await body();
  } finally {
    undo();
    syncBuiltinESMExports();
  }
}

void test("a restore brings the exported workspace back, and keeps the present one aside", async () => {
  const { data, folder, copy, dir } = await exported();
  const before = bytesIn(copy);
  const read = await readBackup(data, copy);
  assert.deepEqual(read, { folder: copy, applications: 1, missing: 0 });
  await stageBackup(data, read.folder, TIME);
  assert.deepEqual(bytesIn(copy), before, "the backup changed");
  assert.equal(existsSync(asideOf(data, TIME)), false, "the workspace moved before the start");
  assert.equal(await starts(data), folder);
  assert.deepEqual(await links(openWorkspace(folder)), ["https://jobs.example.com/first"]);
  assert.ok(existsSync(join(folder, dir, "job.md")));
  assert.equal(statSync(join(folder, dir, "job.md")).mode & 0o777, 0o600);
  const aside = await links(openWorkspace(asideOf(data, TIME)));
  assert.deepEqual(aside.map(String).toSorted(), [
    "https://jobs.example.com/first",
    "https://jobs.example.com/since",
  ]);
  assert.deepEqual(readdirSync(data).toSorted(), ["workspace", `workspace-before-restore-${TIME}`]);
});

async function fullDisk(target: string) {
  writeFileSync(target, "half of a database");
  await Promise.reject(new Error("The disk is full"));
}

void test("an export that fails leaves no folder that looks like a backup", async () => {
  const { folder } = await exported();
  const place = mkdtempSync(join(root, "place-"));
  await assert.rejects(exportWorkspace(folder, place, { backupDb: fullDisk }), /The disk is full/);
  assert.deepEqual(readdirSync(place), []);
});

void test("an export has a backup's name only once it is whole", async () => {
  const { folder, workspace } = await exported();
  const place = mkdtempSync(join(root, "place-"));
  const during: string[] = [];
  const copy = await exportWorkspace(folder, place, {
    backupDb: async (target) => {
      during.push(...readdirSync(place));
      await workspace(backupDatabase(target));
    },
  });
  assert.deepEqual(
    during.map((name) => name.startsWith("applycalm-workspace-")),
    [false],
  );
  assert.deepEqual(readdirSync(place), [basename(copy)]);
  assert.match(basename(copy), /^applycalm-workspace-\d{8}-\d{6}-\w{6}$/);
});

/** Lets no folder be removed, as while another program holds it. */
function held() {
  const { rm } = fs.promises;
  fs.promises.rm = () => Promise.reject(new Error("Another program holds it"));
  return () => void (fs.promises.rm = rm);
}

void test("an export that fails and cannot be removed says both", async () => {
  const { folder } = await exported();
  const place = mkdtempSync(join(root, "place-"));
  await patched(held, () =>
    assert.rejects(exportWorkspace(folder, place, { backupDb: fullDisk }), (error) => {
      assert.ok(error instanceof AggregateError);
      const [first, second] = error.errors.map(String);
      assert.match(first ?? "", /The disk is full/);
      assert.match(second ?? "", /Another program holds it/);
      assert.equal(error.cause, error.errors[0]);
      return true;
    }),
  );
});

void test("an export waits for a program that holds its folder a moment", async () => {
  const { folder } = await exported();
  const place = mkdtempSync(join(root, "place-"));
  for (const code of ["EBUSY", "EPERM", "EACCES"]) {
    let tries = 0;
    const heldAtFirst = () => {
      const { rename } = fs.promises;
      fs.promises.rename = (from, to) => {
        tries += 1;
        const busy = Object.assign(new Error(code), { code });
        return tries < 3 ? Promise.reject(busy) : rename(from, to);
      };
      return () => void (fs.promises.rename = rename);
    };
    await patched(heldAtFirst, async () => {
      const copy = await exportWorkspace(folder, place);
      assert.ok(existsSync(join(copy, DATABASE_FILE)), code);
    });
    assert.equal(tries, 3);
  }
});

void test("a restore brings the searches back, each with its applications", async () => {
  const { data, folder, workspace } = await exported();
  const search = await workspace(addSearch("Support roles, remote"));
  await workspace(putInSearch(1, search));
  const copy = await exportOf(workspace, folder);
  await workspace(putInSearch(1, null));
  await stageBackup(data, copy, TIME);
  await starts(data);
  const restored = openWorkspace(folder);
  assert.deepEqual(await restored(listSearches), [{ id: search, name: "Support roles, remote" }]);
  assert.equal((await restored(listThreadStates))[0]?.searchId, search);
});

void test("a restore brings the side chat back, whose question at work was cut off by the export", async () => {
  const { data, folder, workspace } = await exported();
  const agent = { account: null, accountName: null, model: null, effort: null, serviceTier: null };
  const first = await workspace(askInSideChat(1, { question: "Who answers growers?", agent }));
  await workspace(endSideQuestion(first, { state: "answered", answer: "The support team." }));
  await workspace(askInSideChat(1, { question: "And at night?", agent }));
  const copy = await exportOf(workspace, folder);
  await workspace(clearSideChat(1));
  await stageBackup(data, copy, TIME);
  await starts(data);
  const restored = openWorkspace(folder);
  await settleLastQuit({
    workspace: restored,
    folder,
    journal: heldJournal(folder),
    failed: assert.ifError,
  });
  const chat = await restored(sideChatOf(1));
  assert.deepEqual(
    chat.map(({ question, state, answer }) => ({ question, state, answer })),
    [
      { question: "Who answers growers?", state: "answered", answer: "The support team." },
      { question: "And at night?", state: "appClosed", answer: null },
    ],
  );
});

void test("a restore lets no phone in, as the copy may hold one the person removed since", async () => {
  const { data, folder, workspace } = await exported();
  const lost = { name: "Lost phone", publicKey: new Uint8Array(32).fill(7) };
  const id = await workspace(pairPhone(lost));
  const copy = await exportOf(workspace, folder);
  await workspace(removePhone(id));
  await stageBackup(data, copy, TIME);
  await starts(data);
  const restored = openWorkspace(folder);
  assert.deepEqual(await restored(listPhones), []);
  assert.equal(await restored(findPhone(lost.publicKey)), undefined);
});

void test("a start cut off after the workspace moved aside ends the restore at the next one", async () => {
  const { data, folder, copy } = await exported();
  await stageBackup(data, copy, TIME);
  renameSync(folder, asideOf(data, TIME));
  await workspaceFolder(data);
  assert.deepEqual(await links(openWorkspace(folder)), ["https://jobs.example.com/first"]);
  assert.ok(existsSync(join(asideOf(data, TIME), DATABASE_FILE)));
});

void test("a copy cut off half way is dropped at the next start, and the workspace stays", async () => {
  const { data, folder } = await exported();
  mkdirSync(join(data, `workspace-restoring-${TIME}.part`, "applications"), { recursive: true });
  mkdirSync(join(data, "backup-look-0b8f7c52-6a43-4c1e-9d2f-1f0a5e7b9c3d"));
  await workspaceFolder(data);
  assert.deepEqual(readdirSync(data), ["workspace"]);
  assert.equal((await links(openWorkspace(folder))).length, 2);
});

void test("a start deletes no folder of the person's whose name begins as the app's own does", async () => {
  const { data, folder, workspace } = await exported();
  for (const name of ["backup-look-december", "backup-look-abc123", "workspace-restoring-1.part"]) {
    mkdirSync(join(data, name));
    const copy = await exportOf(workspace, folder, join(data, name));
    await starts(data);
    assert.ok(existsSync(join(copy, DATABASE_FILE)), name);
  }
});

void test("a start that fails on the restored workspace brings the one of before back at the next", async () => {
  const { data, folder, copy } = await exported();
  await stageBackup(data, copy, TIME);
  await workspaceFolder(data);
  assert.equal(isRestoreTried(data), true);
  // The app ended before it kept what it restored.
  const undone: string[] = [];
  await workspaceFolder(data, (kept) => undone.push(kept));
  assert.deepEqual(undone, [join(data, FAILED)]);
  await workspaceFolder(data, (kept) => undone.push(kept));
  assert.equal(undone.length, 1);
  assert.equal(isRestoreTried(data), false);
  assert.equal((await links(openWorkspace(folder))).length, 2);
  assert.deepEqual(readdirSync(data).toSorted(), ["workspace", FAILED]);
  assert.equal((await links(openWorkspace(join(data, FAILED)))).length, 1);
});

void test("a start says that another workspace takes the place of the one before, and only then", async () => {
  const { data, copy } = await exported();
  // Which workspace is in place at each swap, seen before it moves.
  const swaps: (readonly string[])[] = [];
  const start = () =>
    workspaceFolder(data, undefined, () => {
      swaps.push(readdirSync(data).toSorted());
    });
  await start();
  assert.deepEqual(swaps, []);
  await stageBackup(data, copy, TIME);
  await start();
  const atRestore = ["workspace", `workspace-restoring-${TIME}`];
  assert.deepEqual(swaps, [atRestore]);
  // That start failed, so this one puts the workspace of before back.
  await start();
  const wayBack = ["workspace", `workspace-before-restore-${TIME}`, "workspace-restore-tried"];
  assert.deepEqual(swaps, [atRestore, wayBack]);
  await start();
  assert.equal(swaps.length, 2);
});

void test("a restored workspace is kept once the start's own steps worked on it, and not before", async () => {
  const { data, folder, copy } = await exported();
  await stageBackup(data, copy, TIME);
  await workspaceFolder(data);
  const settle = (workspace: Workspace) =>
    settleLastQuit({ workspace, folder, journal: heldJournal(folder), failed: assert.ifError });
  await assert.rejects(settle(() => Promise.reject(new Error("The database cannot be read"))));
  assert.equal(isRestoreTried(data), true);
  await settle(openWorkspace(folder));
  assert.equal(isRestoreTried(data), false);
});

void test("a start says what goes on by itself, and leaves the runs of a restored backup to Continue", async () => {
  const { data, folder, workspace } = await exported();
  await workspace(startRun(await workspace(addApplication(posting("at-work"))), "codex"));
  const copy = await exportOf(workspace, folder);
  const settle = () =>
    settleLastQuit({
      workspace: openWorkspace(folder),
      folder,
      journal: heldJournal(folder),
      failed: assert.ifError,
    });
  const going = (await settle()).map(({ link }) => link);
  assert.deepEqual(going, ["https://jobs.example.com/at-work"]);
  await stageBackup(data, copy, TIME);
  await workspaceFolder(data);
  assert.deepEqual(await settle(), []);
});

void test("a way back cut off half way is ended at the next start", async () => {
  const { data, folder, copy } = await exported();
  await stageBackup(data, copy, TIME);
  await workspaceFolder(data);
  renameSync(folder, join(data, FAILED));
  const undone: string[] = [];
  await workspaceFolder(data, (kept) => undone.push(kept));
  assert.deepEqual(undone, [join(data, FAILED)]);
  assert.equal((await links(openWorkspace(folder))).length, 2);
  assert.equal(isRestoreTried(data), false);
});

for (const [move, from] of [
  ["the workspace aside", "workspace"],
  ["the copy into its place", `workspace-restoring-${TIME}`],
] as const) {
  void test(`a start that cannot move ${move} opens the workspace of before at the next`, async () => {
    const { data, folder, copy } = await exported();
    await stageBackup(data, copy, TIME);
    const refused = Object.assign(new Error("Refused"), { code: "EPERM" });
    const refusing = () => {
      const { rename } = fs.promises;
      fs.promises.rename = (old, to) =>
        old === join(data, from) ? Promise.reject(refused) : rename(old, to);
      return () => {
        fs.promises.rename = rename;
      };
    };
    await patched(refusing, () => assert.rejects(workspaceFolder(data), refused));
    assert.equal(isRestoreTried(data), true);
    const undone: string[] = [];
    await workspaceFolder(data, (kept) => undone.push(kept));
    assert.equal((await links(openWorkspace(folder))).length, 2);
    assert.deepEqual(undone, [join(data, FAILED)]);
    assert.equal((await links(openWorkspace(join(data, FAILED)))).length, 1);
    assert.deepEqual(readdirSync(data).toSorted(), ["workspace", FAILED]);
    await workspaceFolder(data, (kept) => undone.push(kept));
    assert.equal(undone.length, 1);
  });
}

void test("of two copies chosen before one start the last is used, and the person's own is set aside", async () => {
  const { data, folder, copy } = await exported();
  const later = "20261222-101531";
  await stageBackup(data, copy, TIME);
  await openWorkspace(copy)(addApplication(posting("later")));
  await stageBackup(data, copy, later);
  await workspaceFolder(data);
  const marker = readFileSync(join(data, "workspace-restore-tried"), "utf8");
  assert.equal(marker, `workspace-before-restore-${later}`);
  keepRestored(data);
  assert.deepEqual((await links(openWorkspace(folder))).map(String).toSorted(), [
    "https://jobs.example.com/first",
    "https://jobs.example.com/later",
  ]);
  const aside = await links(openWorkspace(asideOf(data, later)));
  assert.deepEqual(aside.map(String).toSorted(), [
    "https://jobs.example.com/first",
    "https://jobs.example.com/since",
  ]);
  assert.deepEqual(readdirSync(data).toSorted(), ["workspace", marker]);
});

void test("no trouble with the data folder keeps a failed start from saying so", async () => {
  const place = join(mkdtempSync(join(root, "place-")), "data");
  writeFileSync(place, "A file of the person's.");
  assert.equal(isRestoreTried(place), false);
  const odd = mkdtempSync(join(root, "odd-"));
  mkdirSync(join(odd, "workspace-restore-tried"));
  assert.equal(isRestoreTried(odd), false);
  for (const code of ["EACCES", "EIO"]) {
    const refusing = () => {
      const { readFileSync: read } = fs;
      fs.readFileSync = () => {
        throw Object.assign(new Error("Refused"), { code });
      };
      return () => {
        fs.readFileSync = read;
      };
    };
    await patched(refusing, () => {
      assert.equal(isRestoreTried(place), false, code);
      return Promise.resolve();
    });
  }
});

void test("a second restore in the same second keeps the workspace set aside first", async () => {
  const { data, copy } = await exported();
  for (const _ of [1, 2]) {
    await stageBackup(data, copy, TIME);
    await starts(data);
  }
  assert.deepEqual(readdirSync(data).toSorted(), [
    "workspace",
    `workspace-before-restore-${TIME}`,
    `workspace-before-restore-${TIME}-2`,
  ]);
  const first = "https://jobs.example.com/first";
  assert.deepEqual(await sortedLinks(asideOf(data, TIME)), [
    first,
    "https://jobs.example.com/since",
  ]);
  assert.deepEqual(await sortedLinks(`${asideOf(data, TIME)}-2`), [first]);
});
