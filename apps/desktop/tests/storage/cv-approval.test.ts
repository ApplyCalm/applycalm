import assert from "node:assert/strict";
import { mkdir, readFile, readdir, rename, rmdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv, EntryKeptOut, listCvs } from "@applycalm/core/cvs";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { addEntry, listEntries, updateEntry } from "@applycalm/core/profile";
import { endRun, proposeRoute, startRun } from "@applycalm/core/runs";
import { keepTailoring, waitingTailoring } from "@applycalm/core/tailor";
import { textOf } from "@applycalm/resume-engine/extract";
import { Effect } from "effect";
import { Statement } from "effect/sql";
import { createInstance } from "i18next";
import ar from "../../locales/ar/app.json" with { type: "json" };
import en from "../../locales/en/app.json" with { type: "json" };
import {
  approvalFiles,
  saveApproval,
  sourceOf,
  toApprove,
  waitingCard,
} from "../../src/main/cv-approval.ts";
import { folderOf } from "../../src/main/cv-saved.ts";
import { tailoredCard } from "../../src/main/cv-tailored.ts";
import { saveEntry } from "../../src/main/profile-store.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { languageOfTag } from "../../src/shared/languages.ts";
import { testFolder } from "./folder.ts";

const shared = "Measured distances";
const before = "Drew train routes";
const hidden = "Confidential railway survey";
const sample = new URL("../../../../packages/resume-engine/tests/fixtures/cv.pdf", import.meta.url);

async function profile(workspace: Workspace, language: "en" | "ar" | "ar-EG") {
  const common = { org: "Sample Geo", startDate: null, endDate: null, skills: [], useInCvs: true };
  const role = await workspace(
    addEntry({
      ...common,
      type: "role",
      roleId: null,
      title: "Cartographer",
      bullets: [shared],
    }),
  );
  const project = await workspace(
    addEntry({
      ...common,
      type: "project",
      roleId: role,
      title: "Railways",
      bullets: [before],
    }),
  );
  const cv = await workspace(
    addCv({
      name: "Maps",
      language,
      title: "Cartographer",
      summary: "",
      entryIds: [role, project],
      template: "clean-classic",
    }),
  );
  const exclude = (editor: Workspace) =>
    editor(
      saveEntry({
        jobId: String(role),
        entryId: String(project),
        name: "Railways",
        text: hidden,
        skills: [],
        useInCvs: false,
        losing: [String(cv)],
      }),
    );
  return { cv, role, exclude };
}

async function waiting(language: "en" | "ar" | "ar-EG" = "en") {
  const folder = testFolder("cv-approval");
  const workspace = openWorkspace(folder);
  const { cv, role, exclude } = await profile(workspace, language);
  const messages = createInstance();
  await messages.init({
    resources: { en: { app: en }, ar: { app: ar } },
    lng: languageOfTag(language) ?? language,
    defaultNS: "app",
  });
  const application = await workspace(
    addApplication({
      sourceUrl: "https://jobs.example.com/maps",
      company: null,
      roleTitle: null,
      location: null,
      status: "in_progress",
    }),
  );
  await workspace(
    recordJob(folder, application, {
      company: "Sample Maps",
      role: "Cartographer",
      description: "Draw maps.",
      language: "en",
    }),
  );
  const run = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(run, { kind: "board_only", evidence: "Only on the board." }));
  await workspace(proposeCv(run, { cv, reasons: ["Maps"], fit: { strengths: [], gaps: [] } }));
  await workspace(chooseCv(application, cv, "en"));
  await workspace(keepTailoring(run, []));
  await workspace(endRun(run, "ended"));
  return { folder, workspace, application, messages, cv, role, exclude };
}

async function excludeProjectOnly(workspace: Workspace) {
  const project = (await workspace(listEntries)).find((entry) => entry.type === "project");
  assert.ok(project);
  // Keep the CV and printed words identical so only the permission changes.
  await workspace(updateEntry(project.id, { ...project, useInCvs: false }));
}

void test("a CV listing an excluded project cannot supply the waiting card or print", async () => {
  const { workspace, application, messages, cv } = await waiting();
  await excludeProjectOnly(workspace);
  await assert.rejects(workspace(sourceOf(cv, messages)), EntryKeptOut);
  await assert.rejects(workspace(toApprove(application, [], messages)), EntryKeptOut);
});

void test("an excluded project removes the waiting card without failing the job read", async () => {
  const { workspace, messages, cv } = await waiting();
  assert.ok(await workspace(waitingCard(cv, [], messages)));
  await excludeProjectOnly(workspace);
  assert.equal(await workspace(waitingCard(cv, [], messages)), null);
});

void test("an exclusion during printing blocks even an unchanged Arabic CV", async () => {
  const { folder, workspace, application, messages } = await waiting("ar");
  const approval = await workspace(toApprove(application, [], messages));
  await excludeProjectOnly(workspace);
  const pdf = await readFile(sample);
  await assert.rejects(workspace(saveApproval(folder, messages, approval, pdf)), EntryKeptOut);
  assert.ok(await workspace(waitingTailoring(application)));
  assert.deepEqual(await readdir(await workspace(folderOf(folder, application))), ["job.md"]);
});

void test("a profile save during the card read cannot put private wording on the waiting CV", async () => {
  const { folder, workspace, messages, cv, role, exclude } = await waiting();
  const editor = openWorkspace(folder);
  await editor(listCvs);
  let saved = false;
  const edit: Statement.Transformer = (statement) =>
    Effect.promise(async () => {
      if (!saved && statement.compile()[0].includes("FROM experience_items")) {
        await exclude(editor);
        saved = true;
      }
      return statement;
    });
  const source = await workspace(
    sourceOf(cv, messages).pipe(Effect.provideService(Statement.CurrentTransformer, edit)),
  );
  assert.ok(saved);
  assert.deepEqual((await workspace(listCvs))[0]?.entryIds, [role]);
  const card = JSON.stringify(tailoredCard(source, []));
  assert.ok(!card.includes(hidden), "The waiting card showed the excluded edit");
  assert.ok(card.includes(shared) && card.includes(before));
  const current = JSON.stringify(tailoredCard(await workspace(sourceOf(cv, messages)), []));
  assert.ok(current.includes(shared) && !current.includes(before) && !current.includes(hidden));
});

void test("an exclusion while printing leaves approval pending and saves no outdated files", async () => {
  const { folder, workspace, application, messages, exclude } = await waiting();
  const approval = await workspace(toApprove(application, [], messages));
  assert.ok(JSON.stringify(approval.printed).includes(before));
  const pdf = await readFile(sample);
  await exclude(workspace);
  await assert.rejects(workspace(saveApproval(folder, messages, approval, pdf)), /CV changed/);
  assert.ok(await workspace(waitingTailoring(application)));
  const at = await workspace(folderOf(folder, application));
  assert.deepEqual(
    (await readdir(at)).filter((name) => name.startsWith("resume.")),
    [],
  );
  const fresh = await workspace(toApprove(application, [], messages));
  for (const item of [fresh.card, fresh.printed]) {
    const text = JSON.stringify(item);
    assert.ok(text.includes(shared) && !text.includes(hidden) && !text.includes(before));
  }
});

void test("a failed record write removes the unapproved PDF and leaves the CV ready for retry", async () => {
  const { folder, workspace, application, messages } = await waiting();
  const approval = await workspace(toApprove(application, [], messages));
  const at = await workspace(folderOf(folder, application));
  const blocked = join(at, "resume.json");
  await mkdir(blocked);
  const pdf = await readFile(sample);
  await assert.rejects(workspace(saveApproval(folder, messages, approval, pdf)));
  assert.ok(await workspace(waitingTailoring(application)));
  assert.deepEqual(
    (await readdir(at)).filter((name) => name.startsWith("resume.")),
    ["resume.json"],
  );
  await rmdir(blocked);
  await workspace(saveApproval(folder, messages, approval, pdf));
  assert.equal(await workspace(waitingTailoring(application)), undefined);
  assert.deepEqual(await readFile(join(at, "resume.pdf")), pdf);
});

void test("Approve CV replaces files left by an interrupted Arabic approval", async () => {
  const { folder, workspace, application, messages } = await waiting("ar");
  const at = await workspace(folderOf(folder, application));
  for (const name of ["resume.pdf", "resume.docx", "resume.json"]) {
    await writeFile(join(at, name), "unfinished");
  }
  const approval = await workspace(toApprove(application, [], messages));
  const pdf = await readFile(sample);
  await workspace(saveApproval(folder, messages, approval, pdf));
  assert.equal(await workspace(waitingTailoring(application)), undefined);
  assert.deepEqual(await readFile(join(at, "resume.pdf")), pdf);
  assert.ok((await readFile(join(at, "resume.json"), "utf8")).includes(shared));
  const bytes = new Uint8Array(await readFile(join(at, "resume.docx")));
  const text = await textOf({ kind: "docx", bytes });
  assert.ok(text.includes(shared) && text.includes(ar.cvSheet.experience));
  assert.deepEqual((await readdir(at)).toSorted(), [
    "job.md",
    "resume.docx",
    "resume.json",
    "resume.pdf",
  ]);
});

void test("a CV tagged with its country's Arabic gets the Word file too", async () => {
  const { folder, workspace, application, messages } = await waiting("ar-EG");
  const approval = await workspace(toApprove(application, [], messages));
  await workspace(saveApproval(folder, messages, approval, await readFile(sample)));
  const at = await workspace(folderOf(folder, application));
  assert.ok((await readdir(at)).includes("resume.docx"));
});

void test("rollback leaves a replacement file alone", async () => {
  const { folder, workspace, application } = await waiting();
  const { prepare, undo } = approvalFiles(folder);
  const pdf = join(await workspace(folderOf(folder, application)), "resume.pdf");
  prepare(pdf)(await readFile(sample));
  await rename(pdf, join(folder, "moved.pdf"));
  await writeFile(pdf, "replacement");
  undo();
  assert.equal(await readFile(pdf, "utf8"), "replacement");
});

void test("rolling back after publishing a replacement restores the original file", async () => {
  const { folder, workspace, application } = await waiting();
  const at = await workspace(folderOf(folder, application));
  const pdf = join(at, "resume.pdf");
  await writeFile(pdf, "previous PDF");
  const { prepare, undo } = approvalFiles(folder);
  const replacement = await readFile(sample);
  prepare(pdf)(replacement);
  assert.deepEqual(await readFile(pdf), replacement);
  undo();
  assert.equal(await readFile(pdf, "utf8"), "previous PDF");
  assert.deepEqual((await readdir(at)).toSorted(), ["job.md", "resume.pdf"]);
});

void test("a failed Arabic approval restores the PDF and Word files it replaced", async () => {
  const { folder, workspace, application, messages } = await waiting("ar");
  const at = await workspace(folderOf(folder, application));
  const approval = await workspace(toApprove(application, [], messages));
  const pdf = await readFile(sample);
  await writeFile(join(at, "resume.pdf"), "previous PDF");
  await writeFile(join(at, "resume.docx"), "previous Word file");
  await mkdir(join(at, "resume.json"));
  await assert.rejects(workspace(saveApproval(folder, messages, approval, pdf)));
  assert.ok(await workspace(waitingTailoring(application)));
  assert.equal(await readFile(join(at, "resume.pdf"), "utf8"), "previous PDF");
  assert.equal(await readFile(join(at, "resume.docx"), "utf8"), "previous Word file");
});

void test("a folder redirected after checking the destination receives no CV bytes", async () => {
  const { folder, workspace, application } = await waiting();
  const at = await workspace(folderOf(folder, application));
  const elsewhere = testFolder("other");
  const files = approvalFiles(folder);
  const save = files.prepare(join(at, "resume.pdf"));
  await rename(at, join(folder, "original"));
  await symlink(elsewhere, at, "junction");
  const pdf = await readFile(sample);
  assert.throws(() => save(pdf));
  files.undo();
  for (const name of await readdir(elsewhere)) {
    assert.equal(
      (await readFile(join(elsewhere, name))).length,
      0,
      "Wrote CV bytes through a link",
    );
  }
});

void test("rollback leaves a moved application folder alone without failing a second time", async () => {
  const { folder, workspace, application } = await waiting();
  const at = await workspace(folderOf(folder, application));
  const moved = join(folder, "moved");
  const files = approvalFiles(folder);
  const saveRecord = files.prepare(join(at, "resume.json"));
  const pdf = await readFile(sample);
  files.prepare(join(at, "resume.pdf"))(pdf);
  await rename(at, moved);
  assert.throws(() => saveRecord(Buffer.from("{}")));
  files.undo();
  assert.deepEqual(await readFile(join(moved, "resume.pdf")), pdf);
  assert.deepEqual((await readdir(moved)).toSorted(), ["job.md", "resume.pdf"]);
});

void test("approval refuses a dangling application folder link before writing", async () => {
  const { folder, workspace, application, messages } = await waiting();
  const at = await workspace(folderOf(folder, application));
  const approval = await workspace(toApprove(application, [], messages));
  const pdf = await readFile(sample);
  await rename(at, join(folder, "original"));
  await symlink(join(folder, "missing"), at, "junction");
  await assert.rejects(
    workspace(saveApproval(folder, messages, approval, pdf)),
    /application folder/,
  );
  assert.ok(await workspace(waitingTailoring(application)));
  assert.deepEqual(await readdir(join(folder, "original")), ["job.md"]);
});

void test("approval refuses a link in place of the application folder", async () => {
  const { folder, workspace, application, messages } = await waiting();
  const approval = await workspace(toApprove(application, [], messages));
  const at = await workspace(folderOf(folder, application));
  const elsewhere = testFolder("other");
  await rename(at, join(folder, "original"));
  await symlink(elsewhere, at, "junction");
  const pdf = await readFile(sample);
  await assert.rejects(workspace(saveApproval(folder, messages, approval, pdf)));
  assert.deepEqual(await readdir(elsewhere), []);
  assert.ok(await workspace(waitingTailoring(application)));
});
