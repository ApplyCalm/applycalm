// What the agent is given of what the person mentioned (docs/T3_FEATURES.md §3): facts its own
// tools can read, as they are when its turn starts, and nothing only the person may give.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import type { Mention } from "@applycalm/core/mentions";
import { keepMessage } from "@applycalm/core/messages";
import { addEntry, type Entry, listEntries } from "@applycalm/core/profile";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { removeEntry } from "@applycalm/core/remove";
import { startRun } from "@applycalm/core/runs";
import {
  editSavedAnswer,
  listSavedAnswers,
  removeSavedAnswer,
} from "@applycalm/core/saved-answers";
import { offeredMentions, toldMention } from "../../src/main/job-mentions.ts";
import { messagesTo, toldAfterSiteTo } from "../../src/main/job-told.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { confirm, JOB, ORCHARD } from "./approved-fill.ts";
import { nextOf } from "./told-turns.ts";

// Made-up data only (AGENTS.md, rule 8).
const ROLE: Entry = {
  type: "role",
  org: "Lumen Atlas",
  title: "Frontend Engineer",
  startDate: "2021-03",
  endDate: null,
  bullets: ["Built the map renderer couriers use in 12 cities"],
  skills: ["TypeScript"],
  useInCvs: true,
  roleId: null,
};
const WORDS = "Say it as you did there.";
const START = "When could you start?";
const PASSPORT = "What is your passport number?";

const applicationTo = (company: string, roleTitle: string) =>
  addApplication({
    company,
    roleTitle,
    location: null,
    sourceUrl: `https://${company.toLowerCase().replace(" ", "-")}.example/careers`,
    status: "in_progress",
  });

/** An application to write in, and another that has two answers saved for any application. */
async function inWorkspace(
  use: (at: {
    workspace: Workspace;
    folder: string;
    here: number;
    other: Mention;
  }) => Promise<void>,
) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-mentions-"));
  try {
    const workspace = openWorkspace(folder);
    const id = await workspace(applicationTo("Kestrel Maps", "Maps Engineer"));
    const run = await workspace(startRun(id, "codex"));
    for (const question of [START, PASSPORT]) await workspace(askQuestion(run, { question }));
    for (const [at, text] of ["From 1 March", "X1234567"].entries())
      await workspace(answerQuestion(id, { number: at + 1, text, save: true }));
    const here = await workspace(applicationTo("Orchard Lane", "Support Engineer"));
    const other: Mention = {
      kind: "application",
      id,
      title: "Maps Engineer",
      org: "Kestrel Maps",
    };
    await use({ workspace, folder, here, other });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Records the job of `application`, whose form the person then confirms. */
async function confirmed(workspace: Workspace, folder: string, application: number) {
  await workspace(recordJob(folder, application, JOB));
  await confirm(workspace, application, ORCHARD);
}

const mentionOf = async (workspace: Workspace, entry: Entry): Promise<Mention> => {
  const id = await workspace(addEntry(entry));
  return { kind: "entry", id, title: entry.title, org: entry.org };
};

void test("another application goes with its job, its status and the saved answers the agent may read", () =>
  inWorkspace(async ({ workspace, here, other }) => {
    // The posting's language is not known here, so the store marks the answer's as unknown.
    const answered = { question: START, answer: "From 1 March", language: "und" };
    const facts = {
      source: "application",
      company: "Kestrel Maps",
      role: "Maps Engineer",
      status: "in_progress",
    };
    assert.deepEqual(await toldMention(workspace, here, other), {
      ...facts,
      savedAnswers: [answered],
    });
    const saved = await workspace(listSavedAnswers);
    const start = saved.find(({ question }) => question === START);
    if (start === undefined) throw new Error("The answer was not saved.");
    await workspace(removeSavedAnswer(start.id));
    assert.deepEqual(await toldMention(workspace, here, other), { ...facts, savedAnswers: [] });
  }));

void test("an answer removed while the check runs does not go", () =>
  inWorkspace(async ({ workspace, here, other }) => {
    let reads = 0;
    const slow: Workspace = async (effect) => {
      reads += 1;
      if (reads === 2)
        for (const { id } of await workspace(listSavedAnswers))
          await workspace(removeSavedAnswer(id));
      return workspace(effect);
    };
    const told = await toldMention(slow, here, other);
    assert.deepEqual("savedAnswers" in told ? told.savedAnswers : undefined, []);
  }));

void test("an entry goes as the experience search gives it, and is gone once it is removed", () =>
  inWorkspace(async ({ workspace, here }) => {
    const mention = await mentionOf(workspace, ROLE);
    const [entry] = await workspace(listEntries);
    assert.deepEqual(await toldMention(workspace, here, mention), { source: "profile", entry });
    await workspace(removeEntry(mention.id));
    const gone = { source: "profile", gone: true };
    assert.deepEqual(await toldMention(workspace, here, mention), gone);
  }));

void test("an entry with a fact only the person may give is not offered and does not go", () =>
  inWorkspace(async ({ workspace, here, other }) => {
    const plain = await mentionOf(workspace, ROLE);
    const bullets = ["Passport number: X1234567"];
    const holds = await mentionOf(workspace, { ...ROLE, org: "Fernbrook", bullets });
    const { entries, applications } = await offeredMentions(workspace, here);
    assert.deepEqual(
      [entries.map(({ id }) => id), applications.map(({ id }) => id)],
      [[plain.id], [other.id]],
    );
    const gone = { source: "profile", gone: true };
    assert.deepEqual(await toldMention(workspace, here, holds), gone);
  }));

void test("a saved answer whose own words hold a private fact does not go, in the box or in a turn", () =>
  inWorkspace(async ({ workspace, folder, here, other }) => {
    for (const saved of await workspace(listSavedAnswers))
      await workspace(editSavedAnswer(saved.id, "My passport number is X1234567"));
    const told = await toldMention(workspace, here, other);
    assert.deepEqual("savedAnswers" in told ? told.savedAnswers : undefined, []);
    await workspace(keepMessage(here, { text: WORDS, mentions: [other] }));
    await confirmed(workspace, folder, here);
    assert.doesNotMatch(
      JSON.stringify(await toldAfterSiteTo(nextOf(folder, workspace), here)),
      /X1234567/,
    );
  }));

void test("a turn after the site reads each thing mentioned once, and one before it reads none", () =>
  inWorkspace(async ({ workspace, folder, here, other }) => {
    const entry = await mentionOf(workspace, ROLE);
    // The same words with no mention, so only its place says which message carries one.
    await workspace(keepMessage(here, { text: WORDS }));
    await workspace(keepMessage(here, { text: WORDS, mentions: [other] }));
    await workspace(keepMessage(here, { text: "Use both.", mentions: [entry, other] }));
    await confirmed(workspace, folder, here);
    const next = nextOf(folder, workspace);
    const { mentioned } = await toldAfterSiteTo(next, here);
    assert.deepEqual(mentioned?.messages, [
      { message: 2, words: WORDS, mentions: [1] },
      { message: 3, words: "Use both.", mentions: [2, 1] },
    ]);
    assert.deepEqual(
      mentioned?.facts.map(({ source }) => source),
      ["application", "profile"],
    );
    assert.equal("mentioned" in (await messagesTo(next, here)), false);
  }));
