import assert from "node:assert/strict";
import { mkdir, readFile, readdir, rename, rmdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { EntryKeptOut, listCvs } from "@applycalm/core/cvs";
import { listEntries, updateEntry } from "@applycalm/core/profile";
import { waitingTailoring } from "@applycalm/core/tailor";
import { textOf } from "@applycalm/resume-engine/extract";
import { Effect } from "effect";
import { Statement } from "effect/sql";
import ar from "../../locales/ar/app.json" with { type: "json" };
import {
  approvalFiles,
  saveApproval,
  sourceOf,
  toApprove,
  waitingCard,
} from "../../src/main/cv-approval.ts";
import { saveCvTemplate } from "../../src/main/cv-edit.ts";
import { folderOf, savedPrint } from "../../src/main/cv-saved.ts";
import { tailoredCard } from "../../src/main/cv-tailored.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { before, hidden, shared, waiting } from "./approval-setup.ts";
import { testFolder } from "./folder.ts";

const sample = new URL("../../../../packages/resume-engine/tests/fixtures/cv.pdf", import.meta.url);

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

/** The files Approve CV leaves for a CV in `language`. */
async function approvedFiles(language: string): Promise<string[]> {
  const { folder, workspace, application, messages } = await waiting(language);
  const approval = await workspace(toApprove(application, [], messages));
  await workspace(saveApproval(folder, messages, approval, await readFile(sample)));
  return readdir(await workspace(folderOf(folder, application)));
}

void test("a CV whose letters a PDF gives back wrong gets the Word file too", async () => {
  for (const language of [
    "ar_EG",
    "he",
    "fa",
    "ur-PK",
    "zh_Hans_CN",
    "hi",
    "bn",
    "ta",
    "km",
    "ja",
    "zh-CN",
  ])
    assert.ok((await approvedFiles(language)).includes("resume.docx"), language);
});

void test("a CV whose PDF reads back whole gets no Word file", async () => {
  for (const language of ["de", "de_CH", "zh-TW", "ko", "th", "el", "uk", "am"])
    assert.ok(!(await approvedFiles(language)).includes("resume.docx"), language);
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

void test("a tailored CV takes its CV's template, and one approved keeps the files it has", async () => {
  const { folder, workspace, application, messages, cv } = await waiting("ar");
  const choose = (template: "compact" | "modern") =>
    workspace(saveCvTemplate({ id: String(cv), template }));
  await choose("modern");
  const approval = await workspace(toApprove(application, [], messages));
  assert.equal(approval.printed.template, "modern");
  await workspace(saveApproval(folder, messages, approval, await readFile(sample)));
  const at = await workspace(folderOf(folder, application));
  const files = () =>
    Promise.all(
      ["resume.pdf", "resume.docx", "resume.json"].map((name) => readFile(join(at, name))),
    );
  const saved = await files();
  assert.equal((await savedPrint(workspace, folder, application)).template, "modern");
  await choose("compact");
  assert.deepEqual(await files(), saved);
});

void test("a template chosen while the CV prints leaves the approval waiting", async () => {
  const { folder, workspace, application, messages, cv } = await waiting();
  const approval = await workspace(toApprove(application, [], messages));
  await workspace(saveCvTemplate({ id: String(cv), template: "compact" }));
  const pdf = await readFile(sample);
  await assert.rejects(workspace(saveApproval(folder, messages, approval, pdf)), /CV changed/);
  assert.ok(await workspace(waitingTailoring(application)));
});
