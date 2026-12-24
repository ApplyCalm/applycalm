// The messages put aside in an application, as the main process keeps them. Made-up data only.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { deleteApplication } from "@applycalm/core/delete";
import type { Mention } from "@applycalm/core/mentions";
import { addEntry } from "@applycalm/core/profile";
import { removeEntry } from "@applycalm/core/remove";
import { createFileWriters } from "../../src/main/file-writers.ts";
import { heldJournal } from "../../src/main/held-journal.ts";
import { jobStash, markDrafts, type StashServices } from "../../src/main/job-stash.ts";
import { settleLastQuit } from "../../src/main/last-quit.ts";
import { workOf } from "../../src/main/under-way.ts";
import { exportMarked } from "../../src/main/workspace-export.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { parseStash, STASH_CHANNELS } from "../../src/shared/message-stash.ts";
import { testFolder } from "./folder.ts";

const applicationTo = (company: string) =>
  addApplication({
    company,
    roleTitle: "Engineer",
    location: null,
    sourceUrl: "https://jobs.example.com/maps",
    status: "in_progress",
  });

async function opened(name: string) {
  const folder = testFolder(name);
  const workspace = openWorkspace(folder);
  const id = await workspace(applicationTo("Kestrel Maps"));
  const services = { workspace, folder, writers: createFileWriters(), failed: assert.ifError };
  return { ...services, services, id, stash: jobStash(services) };
}

/** An entry of the profile, and another application, that a message can mention. */
async function mentioned({ workspace }: Pick<StashServices, "workspace">) {
  const entry = await workspace(
    addEntry({
      type: "role",
      org: "Lumen Atlas",
      title: "Map renderer",
      startDate: "2023-04",
      endDate: null,
      bullets: [],
      skills: [],
      useInCvs: true,
      roleId: null,
    }),
  );
  const other = await workspace(applicationTo("Tern Labs"));
  return [
    { kind: "entry", id: entry, title: "Map renderer", org: "Lumen Atlas" },
    { kind: "application", id: other, title: "Engineer", org: "Tern Labs" },
  ] as const satisfies readonly Mention[];
}

const markOf = ({ kind, id }: Mention): Mention => ({
  kind,
  id,
  title: "",
  org: "",
  deleted: true,
});

const words = (text: string) => ({ text, fields: [] });

void test("messages put aside at the same moment are all kept, and one is taken out", async () => {
  const { id, stash } = await opened("job-stash");
  const application = String(id);
  await Promise.all(
    ["One.", "Two.", "Three."].map((text) => stash.put({ application, ...words(text) })),
  );
  const held = parseStash(await stash.read(application));
  assert.deepEqual(
    held.map(({ text }) => text),
    ["Three.", "Two.", "One."],
  );
  const [, two] = held;
  assert.ok(two !== undefined);
  const left = await stash.drop({ application, id: two.id });
  assert.deepEqual(
    left.map(({ text }) => text),
    ["Three.", "One."],
  );
});

void test("what a message mentions is put aside with it", async () => {
  const { id, stash, services } = await opened("job-stash-mentions");
  const application = String(id);
  const mentions = await mentioned(services);
  await stash.put({ application, ...words("One."), mentions });
  const [held] = parseStash(await stash.read(application));
  assert.deepEqual(held?.mentions, mentions);
});

void test("what the person deletes leaves no name in the messages put aside, one put aside later too", async () => {
  const { id, stash, services, workspace, folder } = await opened("job-stash-deleted");
  const application = String(id);
  const [entry, other] = await mentioned(services);
  const mentions = [entry, other];
  await stash.put({ application, ...words("One."), mentions });
  await workspace(deleteApplication(folder, other.id, join(folder, "deleted")));
  await markDrafts(services);
  await stash.put({ application, ...words("Two."), mentions });
  const held = async () => (await stash.read(application)).map((message) => message.mentions);
  assert.deepEqual(await held(), [
    [entry, markOf(other)],
    [entry, markOf(other)],
  ]);
  await workspace(removeEntry(entry.id));
  await markDrafts(services);
  assert.deepEqual(await held(), [
    [markOf(entry), markOf(other)],
    [markOf(entry), markOf(other)],
  ]);
});

const fileIn = (folder: string, id: number) =>
  join(folder, "attachments", String(id), "stash.json");

void test("a draft is marked as it is read, so one a crash left with a deleted name loses it", async () => {
  const { id, stash, services, workspace, folder } = await opened("job-stash-crash");
  const application = String(id);
  const [entry, other] = await mentioned(services);
  for (const text of ["One.", "Two."])
    await stash.put({ application, ...words(text), mentions: [entry, other] });
  // The app closed right after the delete, before it reached the drafts.
  await workspace(removeEntry(entry.id));
  const read = await stash.read(application);
  assert.deepEqual(
    read.map(({ mentions }) => mentions),
    [
      [markOf(entry), other],
      [markOf(entry), other],
    ],
  );
  assert.ok(!readFileSync(fileIn(folder, id), "utf8").includes(entry.title));
  // What is left after one is taken out is marked too.
  await workspace(deleteApplication(folder, other.id, join(folder, "deleted")));
  const [two] = read;
  assert.ok(two !== undefined);
  const left = await stash.drop({ application, id: two.id });
  assert.deepEqual(
    left.map(({ mentions }) => mentions),
    [[markOf(entry), markOf(other)]],
  );
});

void test("the drafts are shown marked also when their file cannot be mended, which is told of", async () => {
  const { id, services, workspace, folder, stash } = await opened("job-stash-unmended");
  const [entry] = await mentioned(services);
  await stash.put({ application: String(id), ...words("One."), mentions: [entry] });
  await workspace(removeEntry(entry.id));
  // No file can be written where a folder stands.
  mkdirSync(`${fileIn(folder, id)}.part`);
  const told: unknown[] = [];
  const reading = jobStash({ ...services, failed: (error) => told.push(error) });
  const [held] = await reading.read(String(id));
  assert.deepEqual([held?.mentions, told.length], [[markOf(entry)], 1]);
});

void test("the app's start takes a deleted name out of the drafts of every application", async () => {
  const { id, stash, services, workspace, folder } = await opened("job-stash-start");
  const [entry] = await mentioned(services);
  await stash.put({ application: String(id), ...words("One."), mentions: [entry] });
  await workspace(removeEntry(entry.id));
  await settleLastQuit({ workspace, folder, journal: heldJournal(folder), failed: assert.ifError });
  assert.ok(!readFileSync(fileIn(folder, id), "utf8").includes(entry.title));
});

void test("an export holds no deleted name in its drafts, whatever the file it copied held", async () => {
  const { id, stash, services, workspace } = await opened("job-stash-export");
  const [entry] = await mentioned(services);
  await stash.put({ application: String(id), ...words("One."), mentions: [entry] });
  await workspace(removeEntry(entry.id));
  const copy = await exportMarked(services, testFolder("job-stash-exports"));
  const text = readFileSync(fileIn(copy, id), "utf8");
  assert.ok(text.includes("One.") && !text.includes(entry.title));
});

void test("a draft whose mentions cannot be checked is not kept, so a second try keeps it once", async () => {
  const { id, stash, services, workspace } = await opened("job-stash-once");
  const application = String(id);
  const [entry] = await mentioned(services);
  const draft = { application, ...words("One."), mentions: [entry] };
  let reads = 0;
  // The first read finds the application, and the second is that of the marks.
  const failing: Workspace = (effect) =>
    (reads += 1) === 2 ? Promise.reject(new Error("The database is held")) : workspace(effect);
  await assert.rejects(jobStash({ ...services, workspace: failing }).put(draft), /is held/);
  assert.deepEqual(await stash.read(application), []);
  assert.equal((await stash.put(draft)).length, 1);
});

void test("the drafts of every application are marked from one read of what is still there", async () => {
  const { services, workspace } = await opened("job-stash-reads");
  let reads = 0;
  const counted: Workspace = (effect) => {
    reads += 1;
    return workspace(effect);
  };
  const readsNow = async () => {
    reads = 0;
    await markDrafts({ ...services, workspace: counted });
    return reads;
  };
  const withOne = await readsNow();
  for (const company of ["Tern Labs", "Orchard Lane", "Fernbrook"])
    await workspace(applicationTo(company));
  assert.equal(await readsNow(), withOne);
});

void test("a stash that cannot be read is told of and keeps no other from its marks", async () => {
  const { id, stash, services, workspace } = await opened("job-stash-broken");
  const broken = await workspace(applicationTo("Orchard Lane"));
  const [entry] = await mentioned(services);
  for (const one of [broken, id])
    await stash.put({ application: String(one), ...words("One."), mentions: [entry] });
  writeFileSync(join(services.folder, "attachments", String(broken), "stash.json"), "{");
  await workspace(removeEntry(entry.id));
  await assert.rejects(markDrafts(services), AggregateError);
  const [held] = await stash.read(String(id));
  assert.deepEqual(held?.mentions, [markOf(entry)]);
});

void test("no message is put aside for an application that is not there or is being deleted", async () => {
  const { id, folder, writers, stash } = await opened("job-stash-gone");
  await assert.rejects(stash.put({ application: String(id + 1), ...words("One.") }));
  await writers.erase(id, async () => {
    await assert.rejects(stash.put({ application: String(id), ...words("One.") }));
  });
  assert.equal(existsSync(join(folder, "attachments", String(id))), false);
  assert.equal(existsSync(join(folder, "attachments", String(id + 1))), false);
});

void test("a quit waits for a message on its way into the stash or out of it, and not for a read", () => {
  assert.notEqual(workOf(STASH_CHANNELS.put), undefined);
  assert.notEqual(workOf(STASH_CHANNELS.drop), undefined);
  assert.equal(workOf(STASH_CHANNELS.read), undefined);
});
