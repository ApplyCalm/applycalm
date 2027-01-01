// What the agent of one application may find and read of the person's others (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { addApplication, recordJob } from "../src/applications.ts";
import { answerAdding, askApproval } from "../src/approvals.ts";
import { deleteApplication } from "../src/delete.ts";
import { dueTurn } from "../src/fit.ts";
import { shownMessages } from "../src/attachments.ts";
import { searchWords, suggestedAt, suggestedOutside } from "../src/message-reads.ts";
import { rewindTo } from "../src/message-rewind.ts";
import {
  keepMessage,
  messagesOf,
  startFromWords,
  takeMessages,
  toldMessages,
} from "../src/messages.ts";
import {
  addProposed,
  otherApplication,
  otherApplications,
  othersWithAnswers,
} from "../src/other-applications.ts";
import { answerQuestion, askQuestion } from "../src/questions.ts";
import { goesOn, leftOver } from "../src/resume.ts";
import { addRunEvent, endRun, startRun } from "../src/runs.ts";
import { renameApplication } from "../src/threads.ts";
import { moveApplication } from "../src/tracking.ts";
import { atTime, inStore, iso, MINUTE, NOW } from "./filling.ts";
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

void test("an application's agent finds the person's others, never its own, with the answers they gave", () =>
  inFolder(async (folder) => {
    const { own, kestrel, arabic } = await atTime(folder, NOW, seeded(folder));
    await atTime(folder, NOW + MINUTE, moveApplication(kestrel, "ready"));
    const all = await inStore(folder, otherApplications(own));
    // The older one changed last.
    assert.deepEqual(
      all.map(({ id }) => id),
      [kestrel, arabic],
    );
    const answered = await inStore(folder, othersWithAnswers(own));
    assert.deepEqual(
      answered,
      all.map((application) => ({
        application,
        answers:
          application.id === kestrel
            ? [{ question: "Why do you want this job?", answer: "I walk by map every day." }]
            : [],
      })),
    );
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
    assert.deepEqual(await inStore(folder, goesOn), []);
  }));

void test("the agent's words for a job it suggested count as no message of the person's, and the search reads them", () =>
  inFolder(async (folder) => {
    const job = { company: "Orchard Lane https://orchard-lane.example/a", role: "Designer" };
    const said = "Look at the Leipzig office";
    for (const link of [undefined, "https://orchard-lane.example/jobs/7"]) {
      const id = await inStore(folder, addProposed({ ...job, link }));
      assert.notEqual(await inStore(folder, suggestedAt(id)), undefined);
      for (const sent of [messagesOf(id), shownMessages(id)])
        assert.deepEqual(await inStore(folder, sent), []);
      assert.equal(
        await inStore(folder, searchWords(id)),
        "Orchard Lane https://orchard-lane.example/a, Designer",
      );
      await inStore(folder, keepMessage(id, said));
      const told = await inStore(folder, toldMessages(id));
      assert.deepEqual([told.messages, told.newMessages], [[said], [said]]);
    }
    const own = await inStore(folder, startFromWords("Lumen Atlas, Map designer"));
    assert.equal(await inStore(folder, suggestedAt(own)), undefined);
    assert.equal((await inStore(folder, messagesOf(own))).length, 1);
  }));

void test("a job an agent outside ApplyCalm suggested says so, and its words are no message of the person's either", () =>
  inFolder(async (folder) => {
    const job = { company: "Orchard Lane", role: "Designer" };
    const outside = await inStore(folder, addProposed(job, "outside"));
    const inside = await inStore(folder, addProposed(job));
    for (const id of [outside, inside]) {
      assert.notEqual(await inStore(folder, suggestedAt(id)), undefined);
      assert.equal(await inStore(folder, suggestedOutside(id)), id === outside);
      for (const sent of [messagesOf(id), shownMessages(id)])
        assert.deepEqual(await inStore(folder, sent), []);
      assert.equal(await inStore(folder, searchWords(id)), "Orchard Lane, Designer");
      assert.equal(await inStore(folder, dueTurn(id)), "search");
    }
  }));

void test("words the person set aside are no agent's suggestion", () =>
  inFolder(async (folder) => {
    const id = await inStore(folder, addApplication(saved("Lumen Atlas", "Map designer")));
    const text = "Lead with the map work.";
    const message = await atTime(folder, NOW, keepMessage(id, text));
    const run = await inStore(folder, startRun(id, "codex"));
    await inStore(folder, takeMessages(id));
    await inStore(folder, endRun(run, "ended"));
    // This one is still queued, so no turn read it.
    await inStore(folder, keepMessage(id, "Keep it short."));
    assert.equal(await inStore(folder, rewindTo(id, { message, sentAt: iso(NOW) })), true);
    assert.equal(await inStore(folder, suggestedOutside(id)), false);
    assert.equal(await inStore(folder, suggestedAt(id)), undefined);
    assert.equal((await inStore(folder, shownMessages(id))).length, 2, "the feed keeps both");
  }));

const look = (applications: readonly number[]) =>
  ({ kind: "lookedAt", how: "found", applications }) as const;

void test("a delete names the applications whose record tells of the deleted one, each once", () =>
  inFolder(async (folder) => {
    const add = (company: string) => inStore(folder, addApplication(saved(company, "Designer")));
    const [looked, suggested, neither, gone] = [
      await add("Lumen Atlas"),
      await add("Tern Labs"),
      await add("Orchard Lane"),
      await add("Kestrel Maps"),
    ];
    const kept = Effect.gen(function* () {
      const looks = yield* startRun(looked, "codex");
      yield* addRunEvent(looks, look([neither, gone]));
      yield* addRunEvent(looks, look([gone]));
      yield* addRunEvent(yield* startRun(neither, "codex"), look([looked, suggested]));
      yield* addRunEvent(yield* startRun(gone, "codex"), look([neither]));
      const suggests = yield* startRun(suggested, "codex");
      yield* askApproval(suggests, {
        asks: "application",
        job: { company: "Kestrel Maps", role: "Designer" },
      });
      yield* answerAdding(suggests, 1, Effect.succeed(gone));
    });
    await inStore(folder, kept);
    const named = await inStore(folder, deleteApplication(folder, gone, join(folder, "aside")));
    assert.deepEqual(
      named.toSorted((one, other) => one - other),
      [looked, suggested],
    );
  }));
