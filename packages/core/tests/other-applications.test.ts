// What the agent of one application may find and read of the person's others (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { addApplication, recordJob } from "../src/applications.ts";
import { dueTurn } from "../src/fit.ts";
import { keepMessage, messagesOf } from "../src/messages.ts";
import {
  addProposed,
  otherApplication,
  otherApplications,
  searchOthers,
} from "../src/other-applications.ts";
import { answerQuestion, askQuestion } from "../src/questions.ts";
import { goesOn, leftOver } from "../src/resume.ts";
import { startRun } from "../src/runs.ts";
import { renameApplication } from "../src/threads.ts";
import { moveApplication } from "../src/tracking.ts";
import { inStore } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const saved = (company: string, roleTitle: string, sourceUrl: string | null = null) => ({
  company,
  roleTitle,
  location: "Berlin",
  sourceUrl,
  status: "in_progress" as const,
});

/** Three applications: the one that asks, an English one with a kept job and answer, an Arabic one. */
const seeded = (folder: string) =>
  Effect.gen(function* () {
    const own = yield* addApplication(saved("Lumen Atlas", "Map designer"));
    const kestrel = yield* addApplication(
      saved("Kestrel Maps", "Frontend engineer", "https://jobs.example.com/kestrel?from=friend"),
    );
    yield* recordJob(folder, kestrel, {
      company: "Kestrel Maps",
      role: "Frontend engineer",
      description: "You draw accessible tokens for couriers.",
      language: "en",
    });
    const run = yield* startRun(kestrel, "codex");
    yield* askQuestion(run, { question: "Why do you want this job?", draft: "Maps." });
    yield* askQuestion(run, { question: "When could you start?" });
    yield* answerQuestion(kestrel, { number: 1, text: "I walk by map every day.", save: false });
    yield* keepMessage(kestrel, "Mention nothing of my sabbatical");
    yield* renameApplication(kestrel, "The courier one");
    const arabic = yield* addApplication(saved("المسار الهادئ", "مهندسة برمجيات"));
    return { own, kestrel, arabic };
  });

void test("an application's agent finds the person's others, never its own, by the job and the questions asked", () =>
  inFolder(async (folder) => {
    const { own, kestrel, arabic } = await inStore(folder, seeded(folder));
    const ids = async (words: string) =>
      (await inStore(folder, searchOthers(folder, own, words))).map(({ id }) => id);
    const all = await inStore(folder, otherApplications(own));
    assert.deepEqual(new Set(all.map(({ id }) => id)), new Set([kestrel, arabic]));
    assert.deepEqual(await ids("kestrel COURIERS"), [kestrel]);
    assert.deepEqual(await ids("want this job"), [kestrel]);
    assert.deepEqual(await ids("مهندسه"), [arabic]);
    assert.deepEqual(await ids("lumen"), []);
    assert.deepEqual(await ids("  "), []);
  }));

void test("a search never matches the person's answers, messages, own name for it, place or link, so nothing can be guessed there word by word", () =>
  inFolder(async (folder) => {
    const { own } = await inStore(folder, seeded(folder));
    for (const words of ["walk by map", "sabbatical", "courier one", "berlin", "friend"])
      assert.deepEqual(await inStore(folder, searchOthers(folder, own, words)), [], words);
  }));

void test("another application is read with the answers the person gave, and no question left open", () =>
  inFolder(async (folder) => {
    const { own, kestrel } = await inStore(folder, seeded(folder));
    await inStore(folder, moveApplication(kestrel, "applied"));
    const read = await inStore(folder, otherApplication(own, kestrel));
    assert.equal(read?.application.status, "applied");
    assert.notEqual(read?.application.appliedAt, null);
    assert.deepEqual(Object.keys(read?.application ?? {}).toSorted(), [
      "appliedAt",
      "changedAt",
      "company",
      "id",
      "postingClosed",
      "role",
      "savedAt",
      "status",
    ]);
    assert.deepEqual(read?.answers, [
      { question: "Why do you want this job?", answer: "I walk by map every day." },
    ]);
    assert.equal(await inStore(folder, otherApplication(own, own)), undefined);
    assert.equal(await inStore(folder, otherApplication(own, 999)), undefined);
  }));

void test("a proposed application the person said yes to waits for their Continue, by its link or by its company and role", () =>
  inFolder(async (folder) => {
    const job = { company: "Orchard Lane", role: "Systems designer" };
    const link = "https://orchard-lane.example/jobs/7";
    const linked = await inStore(folder, addProposed({ ...job, link }));
    const worded = await inStore(folder, addProposed(job));
    assert.equal(await inStore(folder, dueTurn(linked)), "job");
    assert.equal(await inStore(folder, dueTurn(worded)), "search");
    for (const id of [linked, worded]) {
      assert.equal(await inStore(folder, leftOver(id)), true);
      const kept = await inStore(folder, otherApplication(0, id));
      assert.equal(kept?.application.status, "needs_you");
      assert.equal(kept?.application.company, "Orchard Lane");
    }
    const [words] = await inStore(folder, messagesOf(worded));
    assert.equal(words?.text, "Orchard Lane, Systems designer");
    assert.deepEqual(await inStore(folder, goesOn), []);
  }));
