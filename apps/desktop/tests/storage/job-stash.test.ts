// The messages put aside in an application, as the main process keeps them. Made-up data only.
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { deleteApplication } from "@applycalm/core/delete";
import type { Mention } from "@applycalm/core/mentions";
import { addEntry } from "@applycalm/core/profile";
import { removeEntry } from "@applycalm/core/remove";
import { createFileWriters } from "../../src/main/file-writers.ts";
import { jobStash, markDrafts, type StashServices } from "../../src/main/job-stash.ts";
import { workOf } from "../../src/main/under-way.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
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
  const services = { workspace, folder, writers: createFileWriters() };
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
