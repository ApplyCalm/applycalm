// What the message box is told of what a message may mention, and of what goes with a mention
// (docs/T3_FEATURES.md §3). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { listConfirmedSites, revokeConfirmedSite } from "@applycalm/core/runs";
import { addEntry, type Entry, updateEntry } from "@applycalm/core/profile";
import { removeEntry } from "@applycalm/core/remove";
import { mentionView } from "../../src/main/mention-view.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { parseMentions, parseShownFacts } from "../../src/shared/mentions.ts";
import { confirm, JOB, ORCHARD } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";

const ROLE: Entry = {
  type: "role",
  org: "Lumen Atlas",
  title: "Frontend Engineer",
  startDate: "2021-03",
  endDate: null,
  bullets: ["Built the map renderer couriers use in 12 cities"],
  skills: ["TypeScript"],
  useInCvs: false,
  roleId: null,
};
const SECRET: Entry = { ...ROLE, title: "Clerk", bullets: ["Passport number: X1234567"] };

async function opened(name: string) {
  const folder = testFolder(name);
  const workspace = openWorkspace(folder);
  const applicationTo = (company: string | null, roleTitle: string | null) =>
    workspace(
      addApplication({
        company,
        roleTitle,
        location: null,
        sourceUrl: "https://jobs.example.com/maps",
        status: "in_progress",
      }),
    );
  const writing = await applicationTo("Kestrel Maps", "Maps Engineer");
  const here = String(writing);
  await workspace(recordJob(folder, writing, JOB));
  await confirm(workspace, writing, ORCHARD);
  const other = await applicationTo("Tern Labs", "Mobile Engineer");
  await applicationTo(null, null);
  const entry = await workspace(addEntry(ROLE));
  await workspace(addEntry(SECRET));
  return { here, other, entry, workspace, view: mentionView(workspace) };
}

void test("the box is offered the other applications, then the entries it may name", async () => {
  const { here, other, entry, view } = await opened("mention-view");
  assert.deepEqual(parseMentions(await view.offered(here)), [
    { kind: "application", id: other, title: "Mobile Engineer", org: "Tern Labs" },
    { kind: "entry", id: entry, title: "Frontend Engineer", org: "Lumen Atlas" },
  ]);
});

void test("the box shows of a mention what the agent would be given", async () => {
  const { here, view } = await opened("mention-view-facts");
  const [other, entry] = await view.offered(here);
  assert.ok(other && entry);
  const facts = async (mention: typeof other) =>
    parseShownFacts(await view.facts({ application: here, mention }));
  assert.deepEqual(await facts(other), {
    source: "application",
    company: "Tern Labs",
    role: "Mobile Engineer",
    status: "inProgress",
    savedAnswers: [],
  });
  const { title, org, startDate, endDate, bullets, skills, useInCvs } = ROLE;
  assert.deepEqual(await facts(entry), {
    source: "profile",
    entry: { title, org, startDate, endDate, bullets, skills, useInCvs },
  });
});

void test("the box is told why the agent gets nothing of a mention", async () => {
  const { here, workspace, view } = await opened("mention-view-why");
  const [other, entry] = await view.offered(here);
  assert.ok(other && entry);
  const why = async (mention: typeof other) => {
    const facts = parseShownFacts(await view.facts({ application: here, mention }));
    return "gone" in facts ? [facts.source, facts.why] : undefined;
  };
  assert.deepEqual(await why({ ...entry, title: "Backend Engineer" }), ["profile", "renamed"]);
  assert.deepEqual(await why({ ...other, id: 99 }), ["application", "deleted"]);
  await workspace(updateEntry(entry.id, { ...ROLE, bullets: SECRET.bullets }));
  assert.deepEqual(await why(entry), ["profile", "private"]);
  await workspace(removeEntry(entry.id));
  assert.deepEqual(await why(entry), ["profile", "deleted"]);
});

void test("the box shows nothing going once the person took the site back, and says so", async () => {
  const { here, workspace, view } = await opened("mention-view-site");
  const [other, entry] = await view.offered(here);
  assert.ok(other && entry);
  const facts = async (mention: typeof other) =>
    parseShownFacts(await view.facts({ application: here, mention }));
  for (const { id } of await workspace(listConfirmedSites))
    await workspace(revokeConfirmedSite(id));
  assert.deepEqual(await facts(other), { source: "application", gone: true, why: "site" });
  assert.deepEqual(await facts(entry), { source: "profile", gone: true, why: "site" });
  // What was deleted is said first, as confirming the site again brings none of it back.
  await workspace(removeEntry(entry.id));
  assert.deepEqual(await facts(entry), { source: "profile", gone: true, why: "deleted" });
});
