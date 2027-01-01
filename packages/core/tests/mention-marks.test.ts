// A deleted application or profile entry leaves no name in the messages that mentioned it, and
// nothing new ever takes its number (docs/T3_FEATURES.md §3). Made-up data only.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "../src/applications.ts";
import { shownMessages } from "../src/attachments.ts";
import { deleteApplication } from "../src/delete.ts";
import { mentionFacts } from "../src/mention-facts.ts";
import type { Mention } from "../src/mentions.ts";
import type { PointedField } from "../src/message-fields.ts";
import { keepMessage } from "../src/messages.ts";
import { addEntry, type Entry } from "../src/profile.ts";
import { removeEntry } from "../src/remove.ts";
import { inStore } from "./filling.ts";
import { inFolder } from "./folder.ts";

const KESTREL = {
  company: "Kestrel Maps",
  roleTitle: "Maps Engineer",
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel/maps",
  status: "in_progress" as const,
};
const ROLE: Entry = {
  type: "role",
  org: "Lumen Atlas",
  title: "Map renderer",
  startDate: "2023-04",
  endDate: null,
  bullets: [],
  skills: [],
  useInCvs: true,
  roleId: null,
};
const CITY: PointedField = {
  question: "City",
  kind: "textbox",
  nth: 1,
  of: 1,
  page: "https://jobs.example.com/orchard-lane/apply",
};

/** Two applications to write in, one to mention, and a job with an entry of its own. */
async function made(folder: string) {
  const add = async (company: string) => inStore(folder, addApplication({ ...KESTREL, company }));
  const [first, second, kestrel] = [
    await add("Orchard Lane"),
    await add("Tern Labs"),
    await add(KESTREL.company),
  ];
  const role = await inStore(folder, addEntry(ROLE));
  const work = { ...ROLE, type: "project" as const, title: "Night tiles", roleId: role };
  const project = await inStore(folder, addEntry(work));
  const mentions = {
    kestrel: { kind: "application", id: kestrel, title: KESTREL.roleTitle, org: KESTREL.company },
    role: { kind: "entry", id: role, title: ROLE.title, org: ROLE.org },
    project: { kind: "entry", id: project, title: work.title, org: work.org },
  } satisfies Record<string, Mention>;
  return { first, second, kestrel, role, project, mentions };
}

const markOf = ({ kind, id }: Mention): Mention => ({
  kind,
  id,
  title: "",
  org: "",
  deleted: true,
});
const remove = (folder: string, id: number) =>
  inStore(folder, deleteApplication(folder, id, join(folder, "downloading", "deleted")));
const kept = async (folder: string, application: number) =>
  (await inStore(folder, shownMessages(application))).map(({ mentions, fields }) => ({
    mentions,
    fields,
  }));

void test("a deleted application leaves its number and no name in each message that mentions it", () =>
  inFolder(async (folder) => {
    const { first, second, kestrel, mentions } = await made(folder);
    const both = [mentions.role, mentions.kestrel];
    await inStore(folder, keepMessage(first, { text: "One.", mentions: both, fields: [CITY] }));
    await inStore(folder, keepMessage(second, { text: "Two.", mentions: [mentions.role] }));
    await inStore(folder, keepMessage(second, { text: "Three.", mentions: [mentions.kestrel] }));
    assert.deepEqual(
      (await remove(folder, kestrel)).toSorted((a, b) => a - b),
      [first, second],
    );
    const marked = [mentions.role, markOf(mentions.kestrel)];
    assert.deepEqual(await kept(folder, first), [{ mentions: marked, fields: [CITY] }]);
    assert.deepEqual(await kept(folder, second), [
      { mentions: [mentions.role], fields: undefined },
      { mentions: [markOf(mentions.kestrel)], fields: undefined },
    ]);
  }));

void test("a removed job leaves no name in a message, and neither do the entries under it", () =>
  inFolder(async (folder) => {
    const { first, role, mentions } = await made(folder);
    const all = [mentions.kestrel, mentions.role, mentions.project];
    await inStore(folder, keepMessage(first, { text: "One.", mentions: all }));
    await inStore(folder, removeEntry(role));
    const marked = [mentions.kestrel, markOf(mentions.role), markOf(mentions.project)];
    assert.deepEqual(await kept(folder, first), [{ mentions: marked, fields: undefined }]);
  }));

void test("a new entry with the names of a removed one is not what a message mentioned", () =>
  inFolder(async (folder) => {
    const { first, project, mentions } = await made(folder);
    await inStore(folder, removeEntry(project));
    const again = { ...ROLE, type: "project" as const, title: mentions.project.title };
    assert.notEqual(await inStore(folder, addEntry(again)), project);
    assert.equal(await inStore(folder, mentionFacts(first, mentions.project)), undefined);
  }));

void test("a message sent with what was deleted while it stood in the box keeps no name of it", () =>
  inFolder(async (folder) => {
    const { first, kestrel, mentions } = await made(folder);
    await remove(folder, kestrel);
    await inStore(folder, keepMessage(first, { text: "One.", mentions: [mentions.kestrel] }));
    const [{ mentions: marked = [] } = {}] = await kept(folder, first);
    assert.deepEqual(marked, [markOf(mentions.kestrel)]);
    for (const mark of marked)
      assert.equal(await inStore(folder, mentionFacts(first, mark)), undefined);
  }));
