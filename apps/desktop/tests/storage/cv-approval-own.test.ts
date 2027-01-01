// Approve CV with the person's own file (ARCHITECTURE §7, step 4): the form gets the bytes they
// gave, ApplyCalm's PDF and Word file stand beside them, and nothing goes when either changed.
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { type GivenCvFile, keepOriginal, withOriginals } from "@applycalm/core/cv-originals";
import { append, runsOf, startRun } from "@applycalm/core/runs";
import { waitingTailoring } from "@applycalm/core/tailor";
import { Effect } from "effect";
import { SqlClient, SqlError } from "effect/sql";
import { CvChanged, saveApproval, toApprove, withOwnFile } from "../../src/main/cv-approval.ts";
import { recoverApprovals } from "../../src/main/cv-recover.ts";
import { folderOf, showCvFile } from "../../src/main/cv-saved.ts";
import { waiting } from "./approval-setup.ts";
import { testFolder } from "./folder.ts";

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test files.
const fixtures = new URL("../../../../packages/resume-engine/tests/fixtures/", import.meta.url);
const BYTES = readFileSync(fileURLToPath(new URL("cv.pdf", fixtures)));
const OTHER = readFileSync(fileURLToPath(new URL("blank.pdf", fixtures)));
// ApplyCalm's own PDF has this name, so the person's file must not take its place.
const GIVEN: GivenCvFile = { name: "resume.pdf", kind: "pdf", bytes: BYTES, hasText: true };
const PRINT = Buffer.from("the PDF ApplyCalm printed");
const AT = "2026-12-23T09:00:00.000Z";

/** An application whose CV waits on the person, with the file they gave for it. */
async function withFile(given = GIVEN) {
  const made = await waiting();
  const { folder, workspace, application, cv, messages } = made;
  await workspace(withOriginals(folder, keepOriginal(folder, cv, given)));
  const at = await workspace(folderOf(folder, application));
  const review = (revision?: string) => workspace(toApprove(application, [], messages, revision));
  const approve = async () =>
    workspace(saveApproval(folder, messages, await withOwnFile(made, await review()), PRINT));
  return { ...made, at, review, approve };
}

const eventsOf = async ({ workspace, application }: Awaited<ReturnType<typeof withFile>>) =>
  (await workspace(runsOf(application))).flatMap((run) => run.events);

void test("the person's own file is approved byte for byte, with ApplyCalm's two files beside it", async () => {
  const made = await withFile();
  await made.approve();
  assert.deepEqual(readFileSync(join(made.at, "original", "resume.pdf")), BYTES);
  assert.deepEqual(readFileSync(join(made.at, "resume.pdf")), PRINT);
  assert.deepEqual(readdirSync(made.at).toSorted(), [
    "job.md",
    "original",
    "resume.docx",
    "resume.json",
    "resume.pdf",
  ]);
  const approved = (await eventsOf(made)).at(-1);
  assert.ok(approved?.kind === "tailorApproved");
  assert.deepEqual([approved.file, approved.kept], ["original/resume.pdf", []]);
});

void test("Show CV file reveals the person's own file once they approved it", async () => {
  const made = await withFile();
  await made.approve();
  const shown: string[] = [];
  await showCvFile(made.workspace, made.folder, made.application, (file) => shown.push(file));
  assert.deepEqual(shown, [join(made.at, "original", "resume.pdf")]);
});

void test("Show CV file reveals nothing outside the application's folder", async () => {
  const made = await withFile();
  await made.approve();
  const run = await made.workspace(startRun(made.application, "codex"));
  const elsewhere = {
    kind: "tailorApproved",
    kept: [],
    file: "../../elsewhere.pdf",
    at: AT,
  } as const;
  await made.workspace(append(run, [elsewhere]));
  writeFileSync(join(made.folder, "elsewhere.pdf"), OTHER);
  const shown: string[] = [];
  const showing = showCvFile(made.workspace, made.folder, made.application, (file) =>
    shown.push(file),
  );
  await assert.rejects(showing, /names no CV file/);
  assert.deepEqual(shown, []);
});

void test("the person's own file goes with no change of the agent's kept", async () => {
  const made = await withFile();
  const reviewed = await made.review();
  await assert.rejects(withOwnFile(made, { ...reviewed, kept: [0] }), /none of the changes/);
});

void test("a file changed or gone since the card was read is a changed CV, and saves nothing", async () => {
  const made = await withFile();
  const kept = join(made.folder, "cvs", String(made.cv), "resume.pdf");
  const reviewed = await made.review();
  writeFileSync(kept, OTHER);
  await assert.rejects(withOwnFile(made, reviewed), CvChanged);
  rmSync(kept);
  await assert.rejects(withOwnFile(made, reviewed), CvChanged);
  assert.deepEqual(readdirSync(made.at), ["job.md"]);
});

void test("another file given for the CV is another review, during the print too", async () => {
  const made = await withFile();
  const { folder, workspace, application, cv, messages } = made;
  const reviewed = await made.review();
  const approval = await withOwnFile(made, reviewed);
  await workspace(
    withOriginals(folder, keepOriginal(folder, cv, { ...GIVEN, bytes: OTHER, hasText: false })),
  );
  await assert.rejects(made.review(reviewed.revision), CvChanged);
  await assert.rejects(workspace(saveApproval(folder, messages, approval, PRINT)), CvChanged);
  assert.ok(await workspace(waitingTailoring(application)));
  assert.equal(existsSync(join(made.at, "resume.pdf")), false);
});

/** Leaves `names` in the folder of the person's own file, as approvals cut off or replaced do. */
function leave(at: string, ...names: string[]) {
  const dir = join(at, "original");
  mkdirSync(dir, { recursive: true });
  for (const name of names) writeFileSync(join(dir, name), "the file of before");
  return dir;
}

void test("an approval of ApplyCalm's PDF leaves no file of the person's for the agent to attach", async () => {
  const made = await withFile();
  const dir = leave(made.at, "Rana CV.docx");
  writeFileSync(join(made.at, "resume.docx"), "beside a file that was never approved");
  await made.workspace(saveApproval(made.folder, made.messages, await made.review(), PRINT));
  assert.deepEqual(readdirSync(dir), []);
  assert.deepEqual(readdirSync(made.at).toSorted(), [
    "job.md",
    "original",
    "resume.json",
    "resume.pdf",
  ]);
});

void test("an approval of the person's file leaves that one alone in its folder", async () => {
  const made = await withFile();
  const dir = leave(made.at, "Rana CV.docx", "resume.pdf");
  await made.approve();
  assert.deepEqual(readdirSync(dir), ["resume.pdf"]);
  assert.deepEqual(readFileSync(join(dir, "resume.pdf")), BYTES);
});

void test("an approval refused before it moves anything leaves every file as it was", async () => {
  const made = await withFile();
  const dir = leave(made.at, "Rana CV.docx", "resume.pdf");
  mkdirSync(join(made.at, "resume.json"));
  await assert.rejects(made.approve(), /link or special file/);
  assert.deepEqual(readdirSync(dir).toSorted(), ["Rana CV.docx", "resume.pdf"]);
  assert.equal(readFileSync(join(dir, "resume.pdf"), "utf8"), "the file of before");
  assert.ok(await made.workspace(waitingTailoring(made.application)));
});

void test("an approval the database refuses brings back every file it set aside", async () => {
  const made = await withFile();
  const dir = leave(made.at, "Rana CV.docx", "resume.pdf");
  await made.workspace(
    Effect.flatMap(
      SqlClient.SqlClient,
      (sql) => sql`CREATE TRIGGER refuse BEFORE UPDATE ON agent_runs
        BEGIN SELECT RAISE(ABORT, 'made-up refusal'); END`,
    ),
  );
  await assert.rejects(made.approve(), SqlError.isSqlError);
  assert.deepEqual(readdirSync(dir).toSorted(), ["Rana CV.docx", "resume.pdf"]);
  for (const name of readdirSync(dir))
    assert.equal(readFileSync(join(dir, name), "utf8"), "the file of before");
  assert.ok(await made.workspace(waitingTailoring(made.application)));
});

void test("the start removes each file of the person's that the approval does not name", async () => {
  const cut = "Rana CV.docx.0b4c9a52-5d0f-4a51-9d9e-0f5b7f0a7a11.tmp";
  const composed = "René.pdf".normalize("NFC");
  const cases = [
    // The app stopped before the database kept the approval, so no file was approved.
    { left: ["Rana CV.docx", cut, `${cut}.previous`], file: undefined, stays: [] },
    { left: ["Rana CV.docx"], file: "resume.pdf", stays: [] },
    { left: ["Rana CV.docx", "resume.pdf"], file: "original/resume.pdf", stays: ["resume.pdf"] },
    // A copy from another disk may write é as two characters.
    { left: [composed.normalize("NFD")], file: `original/${composed}`, stays: [composed] },
  ];
  for (const { left, file, stays } of cases) {
    const made = await withFile();
    const dir = leave(made.at, ...left);
    if (file !== undefined) {
      const run = await made.workspace(startRun(made.application, "codex"));
      await made.workspace(append(run, [{ kind: "tailorApproved", kept: [], file, at: AT }]));
    }
    assert.deepEqual(await made.workspace(recoverApprovals(made.folder)), []);
    assert.deepEqual(
      readdirSync(dir).map((name) => name.normalize("NFC")),
      stays,
      file,
    );
  }
});

void test("an application folder that is a link gets nothing, not even a folder", async () => {
  const made = await withFile();
  const approval = await withOwnFile(made, await made.review());
  const elsewhere = testFolder("linked");
  renameSync(made.at, join(made.folder, "moved"));
  symlinkSync(elsewhere, made.at, "junction");
  const saving = made.workspace(saveApproval(made.folder, made.messages, approval, PRINT));
  await assert.rejects(saving, /missing, linked or outside/);
  assert.deepEqual(readdirSync(elsewhere), []);
  assert.ok(await made.workspace(waitingTailoring(made.application)));
});
