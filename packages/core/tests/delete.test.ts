// Deleting an application with everything kept of it (T3_FEATURES §2). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { inspect } from "node:util";
import { Effect, ManagedRuntime } from "effect";
import { SqlClient } from "effect/sql";
import {
  addApplication,
  applicationFolder,
  ApplicationNotFound,
  listApplications,
} from "../src/applications.ts";
import { addActiveTime } from "../src/active-time.ts";
import { chooseAgent } from "../src/agent-choices.ts";
import { giveProfile } from "../src/application-profiles.ts";
import { answerWithFiles, keepPictures } from "../src/attachments.ts";
import {
  deletedIn,
  deleteApplication,
  ownAddresses,
  putBackKept,
  wipeDeleted,
} from "../src/delete.ts";
import { startHelperRun } from "../src/helpers.ts";
import { waitForReset } from "../src/limit-waits.ts";
import { clearWords } from "../src/message-clear.ts";
import { takeMessages } from "../src/messages.ts";
import { askQuestion } from "../src/questions.ts";
import { addRunEvent, endRun, proposeRoute, startRun } from "../src/runs.ts";
import { askInSideChat } from "../src/side-chat.ts";
import { DATABASE_FILE, storageLayer } from "../src/storage.ts";
import { setPinned } from "../src/threads.ts";
import { moveApplication } from "../src/tracking.ts";
import { joinLine } from "../src/waiting-line.ts";
import { approved, atTime, failure, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { ON_SITE } from "./fit-job.ts";
import { inFolder } from "./folder.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const NO_PICK = { account: null, model: null, effort: null, serviceTier: null };

/** An application with a row in every table that can name one, and files in both its folders. */
async function full(folder: string): Promise<number> {
  const id = await approved(folder);
  const sent = [{ name: "form.png", bytes: PNG }];
  await atTime(folder, NOW, keepPictures(folder, id, "The form asks this.", sent));
  await atTime(folder, NOW, setPinned(id, true));
  await atTime(folder, NOW, chooseAgent(id, NO_PICK));
  await atTime(folder, NOW, addActiveTime(id, 60_000));
  const run = await atTime(folder, NOW, startRun(id, "codex"));
  await atTime(folder, NOW, startHelperRun(run, { harness: "codex" }));
  await atTime(folder, NOW, takeMessages(id));
  await atTime(folder, NOW, clearWords(id));
  const number = await atTime(
    folder,
    NOW,
    askQuestion(run, { question: "Which garden is yours?" }),
  );
  const words = { number, text: "The one in the picture.", save: false };
  const garden = [{ name: "garden.png", bytes: PNG }];
  await atTime(folder, NOW, answerWithFiles(folder, id, words, garden));
  const resetsAt = iso(NOW + 60 * MINUTE);
  await atTime(
    folder,
    NOW,
    endRun(run, "failed", { kind: "ended", reason: "usageLimit", resetsAt }),
  );
  assert.equal(
    await atTime(folder, NOW, waitForReset(id, run)),
    true,
    "a helper's run ends no wait",
  );
  await atTime(folder, NOW, moveApplication(id, "applied", "2026-12-10"));
  await atTime(folder, NOW, joinLine(id, {}));
  await atTime(folder, NOW, giveProfile(id, "1"));
  const beside = {
    question: "What does the garden look like?",
    agent: { ...NO_PICK, accountName: null },
  };
  await atTime(folder, NOW, askInSideChat(id, beside));
  const first = Effect.flatMap(
    SqlClient.SqlClient,
    (sql) => sql`INSERT INTO forks ${sql.insert({ application_id: id, family: id })}`,
  );
  await inStore(folder, first);
  const yes = { application_id: id, cv_id: 1, cv_mark: "", adjust: 1, go_on: 1 };
  const chosen = Effect.flatMap(
    SqlClient.SqlClient,
    (sql) => sql`INSERT INTO chosen_jobs ${sql.insert(yes)}`,
  );
  await inStore(folder, chosen);
  return id;
}

/** How many rows each table holds that names an application, by the database's own references. */
const rowsKept = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const tables = yield* sql<{ name: string; parent: string }>`
    SELECT DISTINCT m.name, f."table" AS parent
    FROM sqlite_master m JOIN pragma_foreign_key_list(m.name) f
    WHERE m.type = 'table'
  `;
  const named = new Set(["applications"]);
  for (let grew = true; grew;) {
    grew = false;
    for (const { name, parent } of tables)
      if (named.has(parent) && !named.has(name)) {
        named.add(name);
        grew = true;
      }
  }
  const kept: Record<string, number> = {};
  for (const table of named) {
    const [row] = yield* sql<{ rows: number }>`SELECT COUNT(*) AS rows FROM ${sql(table)}`;
    kept[table] = row?.rows ?? 0;
  }
  return kept;
});

const filesOf = (folder: string) =>
  readdirSync(folder, { recursive: true })
    .map(String)
    .toSorted((a, b) => a.localeCompare(b));

const aside = (folder: string) => join(folder, "downloading", "deleted");

void test("the words of a deleted application are gone from the database file too", () =>
  inFolder(async (folder) => {
    const id = await full(folder);
    const holding = () =>
      readdirSync(folder)
        .filter((name) => name.startsWith(DATABASE_FILE))
        .filter((name) => {
          const kept = readFileSync(join(folder, name));
          return ["The form asks this.", "garden.png", "What does the garden"].some((words) =>
            kept.includes(words),
          );
        });
    assert.deepEqual(holding(), [DATABASE_FILE]);
    // The app keeps the store open until it exits, so the file it writes ahead to stays too.
    const open = ManagedRuntime.make(storageLayer(folder));
    try {
      const write = keepPictures(folder, id, "The form asks this. Twice.", []);
      await open.runPromise(write);
      await open.runPromise(deleteApplication(folder, id, aside(folder)));
      await open.runPromise(wipeDeleted);
      assert.deepEqual(holding(), []);
    } finally {
      await open.dispose();
    }
  }));

void test("a deleted application leaves no row and no file, and every other one stays", () =>
  inFolder(async (folder) => {
    const id = await full(folder);
    const before = await inStore(folder, rowsKept);
    // A new table that names an application must get a row above, so its delete is tested too.
    assert.deepEqual(
      Object.entries(before).filter(([, rows]) => rows === 0),
      [],
    );
    const dir = await inStore(folder, applicationFolder(id));
    assert.ok(dir !== null && existsSync(join(folder, dir)));
    const other = await atTime(folder, NOW, addApplication(OTHER));
    await atTime(folder, NOW, startRun(other, "codex"));

    await inStore(folder, deleteApplication(folder, id, aside(folder)));

    const left = await inStore(folder, listApplications);
    assert.deepEqual(
      left.map((application) => application.id),
      [other],
    );
    const after = await inStore(folder, rowsKept);
    assert.deepEqual(after, {
      ...Object.fromEntries(Object.keys(before).map((table) => [table, 0])),
      applications: 1,
      agent_runs: 1,
    });
    assert.deepEqual(readdirSync(join(folder, "applications")), []);
    assert.deepEqual(readdirSync(join(folder, "attachments")), []);
    // Its own folder and its attachments wait there for the caller to remove.
    assert.equal(existsSync(join(aside(folder), "0", "job.md")), true);
    assert.deepEqual(readdirSync(join(aside(folder), "1")).toSorted(), ["1.png", "1000000001.png"]);
  }));

const OTHER = {
  company: "Orchard Lane",
  roleTitle: "Garden Planner",
  location: null,
  sourceUrl: "https://orchard-lane.example/jobs/1",
  status: "in_progress" as const,
};

void test("a new application never takes the number of a deleted one", () =>
  inFolder(async (folder) => {
    const first = await atTime(folder, NOW, addApplication(OTHER));
    const last = await atTime(folder, NOW, addApplication(OTHER));
    await inStore(folder, deleteApplication(folder, last, aside(folder)));
    await inStore(folder, deleteApplication(folder, first, aside(folder)));
    assert.equal(await atTime(folder, NOW, addApplication(OTHER)), last + 1);
  }));

void test("a delete the database refuses leaves the rows and the files as they were", () =>
  inFolder(async (folder) => {
    const id = await full(folder);
    const before = await inStore(folder, rowsKept);
    const files = filesOf(folder);
    const refuse = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`CREATE TRIGGER refuse BEFORE DELETE ON applications
        BEGIN SELECT RAISE(ABORT, 'Refused'); END`;
    });
    await inStore(folder, refuse);
    const refusal = await failure(folder, deleteApplication(folder, id, aside(folder)));
    assert.match(inspect(refusal, { depth: 9 }), /Refused/);
    assert.deepEqual(await inStore(folder, rowsKept), before);
    assert.deepEqual(filesOf(folder), files);
  }));

void test("a folder that cannot be set aside keeps the application", () =>
  inFolder(async (folder) => {
    const id = await full(folder);
    const before = await inStore(folder, rowsKept);
    // A file where the folder goes stands in for a disk that refuses the move.
    mkdirSync(join(folder, "downloading"));
    writeFileSync(aside(folder), "");
    await assert.rejects(inStore(folder, deleteApplication(folder, id, aside(folder))));
    assert.deepEqual(await inStore(folder, rowsKept), before);
    const dir = await inStore(folder, applicationFolder(id));
    assert.ok(dir !== null && existsSync(join(folder, dir, "job.md")));
    assert.equal(readdirSync(join(folder, "attachments", String(id))).length, 2);
  }));

void test("an application already gone answers that it is not there", () =>
  inFolder(async (folder) => {
    const error = await failure(folder, deleteApplication(folder, 7, aside(folder)));
    assert.ok(error instanceof ApplicationNotFound);
  }));

void test("the next start puts back what a delete the app closed on had set aside", () =>
  inFolder(async (folder) => {
    const id = await full(folder);
    const staging = join(folder, "downloading");
    const own = await inStore(folder, applicationFolder(id));
    assert.ok(own);
    const files = filesOf(folder);
    // The app closed with both folders moved and the rows not yet gone.
    const moved = deletedIn(staging, id);
    mkdirSync(moved, { recursive: true });
    renameSync(join(folder, own), join(moved, "0"));
    renameSync(join(folder, "attachments", String(id)), join(moved, "1"));
    await inStore(folder, putBackKept(folder, staging));
    assert.deepEqual(
      filesOf(folder).filter((file) => !file.startsWith("downloading")),
      files,
    );
    assert.deepEqual(
      readdirSync(staging, { recursive: true, withFileTypes: true }).filter((at) => at.isFile()),
      [],
    );
  }));

void test("the next start brings back no file of an application that is gone", () =>
  inFolder(async (folder) => {
    const id = await full(folder);
    const staging = join(folder, "downloading");
    await inStore(folder, putBackKept(folder, staging));
    await inStore(folder, deleteApplication(folder, id, deletedIn(staging, id)));
    await inStore(folder, putBackKept(folder, staging));
    assert.equal(existsSync(join(folder, "attachments", String(id))), false);
    assert.equal(existsSync(join(deletedIn(staging, id), "1")), true);
  }));

void test("a job's own addresses are its link and its form, each in full", () =>
  inFolder(async (folder) => {
    const link = "https://jobs.kestrel.example/2026?opening=fern";
    const form = "https://apply.kestrel.example/forms?id=7";
    const id = await atTime(
      folder,
      NOW,
      addApplication({
        company: null,
        roleTitle: null,
        location: null,
        sourceUrl: link,
        status: "in_progress",
      }),
    );
    assert.deepEqual(await inStore(folder, ownAddresses(id)), [link]);
    const run = await atTime(folder, NOW, startRun(id, "codex"));
    const step = { kind: "step", step: "openedJob", detail: "jobs.kestrel.example/2026" } as const;
    await atTime(folder, NOW, addRunEvent(run, step));
    await atTime(folder, NOW, proposeRoute(run, { ...ON_SITE, url: form }));
    assert.deepEqual(await inStore(folder, ownAddresses(id)), [link, form]);
  }));
