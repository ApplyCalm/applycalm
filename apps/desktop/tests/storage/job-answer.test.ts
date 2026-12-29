// The person's answer on a question card with the files attached to it: kept whole or not at all,
// and read by the fill turn after it.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { shownAnswerFiles } from "@applycalm/core/answer-files";
import { applicationFolder } from "@applycalm/core/applications";
import { askQuestion, givenAnswers, QuestionAnswered } from "@applycalm/core/questions";
import { endRun, startRun } from "@applycalm/core/runs";
import { keepAnswer } from "../../src/main/job-answer.ts";
import { fillingTurn } from "../../src/main/job-fill.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const WHY = "Why do you want to work at Orchard Lane?";
const START = "When can you start?";
const ANSWER = "I run a community garden. The picture and the notes show it.";
const PICTURE = {
  name: "garden.png",
  bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]),
};
const FIXTURES = join(import.meta.dirname, "../../../../packages/resume-engine/tests/fixtures");
const documentFile = (name: string) => ({
  name,
  bytes: new Uint8Array(readFileSync(join(FIXTURES, name))),
});

/** An application whose fill asked WHY, with what keeps an answer to it. */
async function asked(folder: string, workspace: Workspace) {
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  const fill = await workspace(startRun(application, "codex"));
  await workspace(askQuestion(fill, { question: WHY }));
  await workspace(askQuestion(fill, { question: START }));
  await workspace(endRun(fill, "ended"));
  const changed: number[] = [];
  const failures: unknown[] = [];
  const services = {
    workspace,
    files: { folder },
    changed: (id: number) => changed.push(id),
    actionFailed: (error: unknown) => void failures.push(error),
  };
  const reply = { application: String(application), number: 1, text: ANSWER, save: false };
  const answering = oneAtATime();
  return {
    application,
    changed,
    failures,
    keep: (pictures: Parameters<typeof keepAnswer>[2]) => keepAnswer(services, answering, pictures),
    reply,
  };
}

const answersFile = async (folder: string, workspace: Workspace, application: number) => {
  const own = await workspace(applicationFolder(application));
  assert.ok(own !== null);
  return JSON.parse(readFileSync(join(folder, own, "answers.json"), "utf8"));
};

void test("the fill turn after an answer is sent its picture and the text of its document", async () => {
  const folder = testFolder("applycalm-job-answer-");
  const workspace = openWorkspace(folder);
  const { application, changed, keep, reply } = await asked(folder, workspace);
  const cv = documentFile("cv.pdf");
  assert.deepEqual(await keep({ ...reply, pictures: [PICTURE, cv] }), { kept: true });
  assert.deepEqual(changed, [application]);
  assert.deepEqual(await answersFile(folder, workspace, application), [
    { question: WHY, answer: ANSWER },
  ]);
  assert.deepEqual(await workspace(shownAnswerFiles(application)), [
    {
      question: 1,
      pictures: [{ id: 1_000_000_001, name: "garden.png" }],
      documents: [{ id: 1_000_000_002, name: "cv.pdf", size: cv.bytes.length }],
    },
  ]);
  const next = {
    workspace,
    folder,
    changed: () => undefined,
    playbooks: [],
    appLanguage: () => "en" as const,
    runTurn: () => Promise.resolve(false),
    runIfIdle: () => Promise.resolve(false),
  };
  const { turn } = await fillingTurn(next, application, LINK);
  const words = typeof turn === "function" ? await turn(new AbortController().signal) : turn;
  assert.deepEqual(words.pictures, [{ ...PICTURE, kind: "png" }]);
  const data = JSON.parse(words.task.slice(words.task.lastIndexOf("\n") + 1));
  assert.deepEqual(data.answers, [
    { question: WHY, answer: ANSWER, files: ["garden.png", "cv.pdf"] },
  ]);
  assert.deepEqual(data.pictures, ["garden.png"]);
  assert.equal(data.documents[0].name, "cv.pdf");
  assert.match(data.documents[0].text, /Rana Example/);
});

void test("an answer without files is kept while another's document is still read", async () => {
  const folder = testFolder("applycalm-job-answer-");
  const workspace = openWorkspace(folder);
  const { application, keep, reply } = await asked(folder, workspace);
  const order: string[] = [];
  const document = keep({ ...reply, pictures: [documentFile("cv.pdf")] });
  const words = keep({ ...reply, number: 2, text: "In May" });
  await Promise.all([
    document.then(() => order.push("document")),
    words.then(() => order.push("words")),
  ]);
  assert.deepEqual(order, ["words", "document"]);
  // The answer kept last wrote both to answers.json.
  assert.deepEqual(await answersFile(folder, workspace, application), [
    { question: WHY, answer: ANSWER },
    { question: START, answer: "In May" },
  ]);
});

void test("a question answered while a document is read keeps that answer and none of the files", async () => {
  const folder = testFolder("applycalm-job-answer-");
  const workspace = openWorkspace(folder);
  const { application, keep, reply } = await asked(folder, workspace);
  const document = keep({ ...reply, pictures: [documentFile("cv.pdf")] });
  const refused = assert.rejects(document, QuestionAnswered);
  assert.deepEqual(await keep({ ...reply, text: "In a word: gardens." }), { kept: true });
  await refused;
  assert.deepEqual(await workspace(givenAnswers(application)), [
    { question: WHY, answer: "In a word: gardens." },
  ]);
  assert.deepEqual(await workspace(shownAnswerFiles(application)), []);
});

void test("an answer that was kept says so though its copy on the disk could not be written", async () => {
  const folder = testFolder("applycalm-job-answer-");
  const workspace = openWorkspace(folder);
  const { application, failures, keep, reply } = await asked(folder, workspace);
  const own = await workspace(applicationFolder(application));
  assert.ok(own !== null);
  const file = join(folder, own, "answers.json");
  mkdirSync(file);
  assert.deepEqual(await keep(reply), { kept: true });
  assert.equal(failures.length, 1);
  assert.match(String(failures[0]), /EISDIR|EPERM|EEXIST|ENOTEMPTY/);
  assert.deepEqual(await workspace(givenAnswers(application)), [{ question: WHY, answer: ANSWER }]);
  rmdirSync(file);
  assert.deepEqual(await keep({ ...reply, number: 2, text: "Soon" }), { kept: true });
  assert.deepEqual(await answersFile(folder, workspace, application), [
    { question: WHY, answer: ANSWER },
    { question: START, answer: "Soon" },
  ]);
});

void test("a file that cannot be read keeps no part of the answer, and says why", async () => {
  const folder = testFolder("applycalm-job-answer-");
  const workspace = openWorkspace(folder);
  const { application, keep, reply } = await asked(folder, workspace);
  assert.deepEqual(await keep({ ...reply, pictures: [PICTURE, documentFile("blank.pdf")] }), {
    kept: false,
    reason: "noText",
    picture: "blank.pdf",
  });
  assert.deepEqual(await workspace(givenAnswers(application)), []);
  // The same card still takes the words alone.
  assert.deepEqual(await keep(reply), { kept: true });
  assert.deepEqual(await answersFile(folder, workspace, application), [
    { question: WHY, answer: ANSWER },
  ]);
});
