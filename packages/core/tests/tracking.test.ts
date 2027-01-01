// The person's own moves of an application, and the record it keeps once sent (PRD, Journey B
// step 9; DESIGN.md, The record of an application). Claude chose these while the owner was away
// (PROGRESS, Questions 16).
import assert from "node:assert/strict";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import {
  addApplication,
  ApplicationNotFound,
  applicationFolder,
  recordJob,
} from "../src/applications.ts";
import { listCvs } from "../src/cvs.ts";
import { keepAttached } from "../src/fill.ts";
import { dueTurn } from "../src/fit.ts";
import { listFollowUps, takeDue } from "../src/follow-ups.ts";
import { answerQuestion, askQuestion } from "../src/questions.ts";
import { endRun, startRun } from "../src/runs.ts";
import { setSettled } from "../src/settle.ts";
import { listThreadStates } from "../src/threads.ts";
import { askFrame } from "../src/frame-ask.ts";
import {
  keepAnswersFile,
  keptRecord,
  moveApplication,
  placeOf,
  sentCv,
  undoArchive,
} from "../src/tracking.ts";
import { approved, atTime, BOARD, failure, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder, plain } from "./folder.ts";
import { keptMode } from "./kept-mode.ts";
import { answerCard } from "./site-card.ts";

// Made-up data only (AGENTS.md, rule 8).
const WHY = "Why do you want to work at Kestrel Maps?";
const ANSWER = "Couriers read my maps every day, and I want to make them clearer.";
const START = "When could you start?";
const UNREAD = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/orchard-lane/support",
  status: "in_progress" as const,
};

/** The status, the day of applying and the last change of each application, the first first. */
const columns = (folder: string) =>
  inStore(
    folder,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(
        yield* sql`
        SELECT status, applied_at AS appliedAt, updated_at AS updatedAt
        FROM applications ORDER BY id
      `,
      );
    }),
  );

void test("a move keeps the status the person chose, when they chose it, and the day they applied", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, moveApplication(application, "applied"));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "interview"));
    assert.deepEqual(await columns(folder), [
      { status: "interview", appliedAt: iso(NOW + MINUTE), updatedAt: iso(NOW + 2 * MINUTE) },
    ]);
    const record = await inStore(folder, keptRecord(folder, application));
    assert.deepEqual(record.moves, [
      { status: "applied", at: iso(NOW + MINUTE) },
      { status: "interview", at: iso(NOW + 2 * MINUTE) },
    ]);
  }));

void test("undoing an archive leaves the application as if it was never archived", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, moveApplication(application, "applied", "2027-01-05"));
    await atTime(folder, NOW + MINUTE, setSettled(application, true));
    assert.deepEqual(
      await inStore(
        folder,
        takeDue(() => true),
      ),
      [application],
    );
    const before = await columns(folder);
    const place = await inStore(folder, placeOf(application));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "archived"));
    assert.equal(await atTime(folder, NOW + 3 * MINUTE, undoArchive(application, place)), true);
    assert.deepEqual(await columns(folder), before);
    const record = await inStore(folder, keptRecord(folder, application));
    assert.deepEqual(record.moves, [{ status: "applied", at: iso(NOW + MINUTE) }]);
    const [state] = await inStore(folder, listThreadStates);
    assert.equal(state?.settledAt, iso(NOW + MINUTE));
    assert.deepEqual(await inStore(folder, listFollowUps), [{ application, dueOn: "2027-01-05" }]);
    // The person was told of it before the archive, so nothing tells of it again.
    assert.deepEqual(
      await inStore(
        folder,
        takeDue(() => true),
      ),
      [],
    );
  }));

void test("an undo changes nothing once the person moved the archived application", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const place = await inStore(folder, placeOf(application));
    await atTime(folder, NOW + MINUTE, moveApplication(application, "archived"));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "interview"));
    const moved = await columns(folder);
    assert.equal(await atTime(folder, NOW + 3 * MINUTE, undoArchive(application, place)), false);
    assert.deepEqual(await columns(folder), moved);
    const record = await inStore(folder, keptRecord(folder, application));
    assert.equal(record.moves.length, 2);
  }));

void test("a move to the status the application has keeps nothing", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW + MINUTE, moveApplication(application, "in_progress"));
    assert.deepEqual(await columns(folder), [
      { status: "in_progress", appliedAt: null, updatedAt: iso(NOW) },
    ]);
    assert.deepEqual((await inStore(folder, keptRecord(folder, application))).moves, []);
  }));

void test("a move to the saved status is kept while the row shows that the agent stopped", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, endRun(run, "failed", { kind: "ended", reason: "stopped" }));
    await atTime(folder, NOW + MINUTE, moveApplication(application, "in_progress"));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "in_progress"));
    assert.deepEqual((await inStore(folder, keptRecord(folder, application))).moves, [
      { status: "in_progress", at: iso(NOW + MINUTE) },
    ]);
  }));

void test("an application that does not exist is neither moved nor read", () =>
  inFolder(async (folder) => {
    assert.deepEqual(
      await failure(folder, moveApplication(7, "archived")),
      new ApplicationNotFound({ id: 7 }),
    );
    assert.deepEqual(
      await failure(folder, keptRecord(folder, 7)),
      new ApplicationNotFound({ id: 7 }),
    );
  }));

void test("the record keeps the confirmed site, the CV sent, the answers given and the job", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, askQuestion(fill, { question: WHY }));
    await atTime(
      folder,
      NOW,
      answerQuestion(application, { number: 1, text: ANSWER, save: false }),
    );
    const [cv] = await inStore(folder, listCvs);
    assert.deepEqual(await inStore(folder, keptRecord(folder, application)), {
      site: "apply.workable.example",
      cv: { id: cv?.id, name: "Maps", file: "resume.pdf" },
      answers: [{ question: WHY, answer: ANSWER }],
      job: {
        language: "en",
        text: ["Kestrel Maps draws the delivery maps couriers read on their phones."],
      },
      moves: [],
      activeMs: 0,
    });
  }));

void test("the record names the file of the CV the form holds, the person's own or ApplyCalm's in its place", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const own = "original/Rana Example CV.pdf";
    // The approval `approved` keeps is ApplyCalm's PDF, so this makes it one of the person's file.
    await atTime(
      folder,
      NOW,
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`UPDATE agent_runs SET events_json = replace(events_json, 'resume.pdf', ${own})`;
      }),
    );
    const file = async () => (await inStore(folder, sentCv(application)))?.file;
    assert.equal(await file(), own);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, keepAttached(fill, { field: "Resume", file: own }));
    await atTime(folder, NOW, keepAttached(fill, { field: "Cover letter", file: "letter.pdf" }));
    assert.equal(await file(), own);
    await atTime(folder, NOW, keepAttached(fill, { field: "Resume", file: "resume.docx" }));
    assert.equal(await file(), "resume.docx");
  }));

void test("the record names the site of the form, and not that of a frame confirmed inside it", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const domain = "forms.kestrel-hiring.example";
    await atTime(folder, NOW, askFrame(fill, `https://${domain}/embed`));
    await atTime(folder, NOW, answerCard(application, { domain, confirmed: true }));
    const { site } = await inStore(folder, keptRecord(folder, application));
    assert.equal(site, "apply.workable.example");
  }));

void test("the record of a job sent without a form keeps its CV, and names no site and no answer", () =>
  inFolder(async (folder) => {
    const application = await approved(folder, BOARD);
    const record = await inStore(folder, keptRecord(folder, application));
    const [cv] = await inStore(folder, listCvs);
    assert.deepEqual(
      [record.site, record.cv, record.answers],
      [null, { id: cv?.id, name: "Maps", file: "resume.pdf" }, []],
    );
  }));

void test("the record of a job the agent has not read names no site, CV or job", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(UNREAD));
    assert.deepEqual(await inStore(folder, keptRecord(folder, application)), {
      site: null,
      cv: null,
      answers: [],
      job: null,
      moves: [],
      activeMs: 0,
    });
  }));

void test("the record keeps the job's paragraphs, in Arabic when the posting is", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(UNREAD));
    const job = {
      company: "رمال للبرمجيات",
      role: "مهندسة واجهات أمامية",
      description: "تبني رمال أنظمة الحجز.\n\n  ستعملين على واجهة الحجز.  \n\n\n",
      language: "ar",
    };
    await atTime(folder, NOW, recordJob(folder, application, job));
    assert.deepEqual((await inStore(folder, keptRecord(folder, application))).job, {
      language: "ar",
      text: ["تبني رمال أنظمة الحجز.", "ستعملين على واجهة الحجز."],
    });
  }));

void test("no turn is due while the application is out of work, and the turn it was due is due once it is back", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    await atTime(folder, NOW + MINUTE, moveApplication(application, "archived"));
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "needs_you"));
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
  }));

void test("answers.json in the application's folder holds each answer given so far, in the order asked", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, askQuestion(fill, { question: WHY }));
    await atTime(folder, NOW, askQuestion(fill, { question: START }));
    const give = async (number: number, text: string) => {
      await atTime(folder, NOW, answerQuestion(application, { number, text, save: false }));
      await inStore(folder, keepAnswersFile(folder, application));
      const dir = await inStore(folder, applicationFolder(application));
      const file = join(folder, dir ?? "", "answers.json");
      const handle = await open(file, "r");
      try {
        assert.equal((await handle.stat()).mode & 0o777, keptMode(0o600));
        return JSON.parse(await handle.readFile("utf8"));
      } finally {
        await handle.close();
      }
    };
    assert.deepEqual(await give(2, "From 1 March"), [{ question: START, answer: "From 1 March" }]);
    assert.deepEqual(await give(1, ANSWER), [
      { question: WHY, answer: ANSWER },
      { question: START, answer: "From 1 March" },
    ]);
  }));
