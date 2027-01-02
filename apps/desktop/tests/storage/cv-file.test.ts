// Showing an application's saved CV PDF in the file manager (Next 27; PRD §5), and reading it for
// the page's PDF viewer (browser-panels.md rows 302 to 304).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, renameSync, rmSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { savedPdf, showCvFile } from "../../src/main/cv-saved.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { SAVED_PDF_BYTES_MAX } from "../../src/shared/cv-sheet.ts";
import { removeFolder } from "../temp-folder.ts";

async function inFolder<A>(body: (folder: string) => Promise<A>): Promise<A> {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-cv-file-"));
  try {
    return await body(folder);
  } finally {
    removeFolder(folder);
  }
}

void test("showCvFile reveals resume.pdf inside the application folder and refuses when absent", () =>
  inFolder(async (folder) => {
    const workspace = openWorkspace(folder);
    const id = await workspace(
      addApplication({
        company: null,
        roleTitle: null,
        location: null,
        sourceUrl: "https://orchard-lane.example/jobs/1",
        status: "applied",
      }),
    );
    const opened: string[] = [];
    await assert.rejects(() =>
      showCvFile(workspace, folder, id, (file) => {
        opened.push(file);
      }),
    );

    const dir = await workspace(
      recordJob(folder, id, {
        company: "Orchard Lane",
        role: "Designer",
        description: "Design workflows.",
        language: "en",
      }),
    );
    await assert.rejects(() =>
      showCvFile(workspace, folder, id, (file) => {
        opened.push(file);
      }),
    );

    const pdf = join(folder, dir, "resume.pdf");
    writeFileSync(pdf, "%PDF-1.4\n");
    await showCvFile(workspace, folder, id, (file) => {
      opened.push(file);
    });
    assert.deepEqual(opened, [pdf]);
  }));

void test("savedPdf reads resume.pdf's bytes, and refuses one missing, past the limit or a link", () =>
  inFolder(async (folder) => {
    const workspace = openWorkspace(folder);
    const id = await workspace(
      addApplication({
        company: null,
        roleTitle: null,
        location: null,
        sourceUrl: "https://orchard-lane.example/jobs/2",
        status: "applied",
      }),
    );
    const dir = await workspace(
      recordJob(folder, id, {
        company: "Orchard Lane",
        role: "Designer",
        description: "Design.",
        language: "en",
      }),
    );
    await assert.rejects(() => savedPdf(workspace, folder, id));
    const pdf = join(folder, dir, "resume.pdf");
    writeFileSync(pdf, "%PDF-1.4\n");
    const bytes = await savedPdf(workspace, folder, id);
    assert.deepEqual(bytes, new TextEncoder().encode("%PDF-1.4\n"));
    // The bytes cross to the page whole, so nothing of the main process's memory rides with them.
    assert.equal(bytes.buffer.byteLength, bytes.byteLength);

    truncateSync(pdf, SAVED_PDF_BYTES_MAX + 1);
    await assert.rejects(() => savedPdf(workspace, folder, id), /larger than/);

    rmSync(pdf);
    const elsewhere = join(folder, "elsewhere.pdf");
    writeFileSync(elsewhere, "%PDF-1.4\n");
    symlinkSync(elsewhere, pdf);
    await assert.rejects(() => savedPdf(workspace, folder, id));
  }));

void test("savedPdf refuses a link in place of a folder above the PDF, and a pipe in its place", () =>
  inFolder(async (folder) => {
    const workspace = openWorkspace(folder);
    const id = await workspace(
      addApplication({
        company: null,
        roleTitle: null,
        location: null,
        sourceUrl: "https://orchard-lane.example/jobs/3",
        status: "applied",
      }),
    );
    const dir = await workspace(
      recordJob(folder, id, {
        company: "Orchard Lane",
        role: "Designer",
        description: "Design.",
        language: "en",
      }),
    );
    const at = join(folder, dir);
    const elsewhere = join(folder, "elsewhere");
    renameSync(at, elsewhere);
    writeFileSync(join(elsewhere, "resume.pdf"), "%PDF-1.4\n");
    symlinkSync(elsewhere, at);
    await assert.rejects(() => savedPdf(workspace, folder, id), /is a link/);

    rmSync(at);
    renameSync(elsewhere, at);
    const pdf = join(at, "resume.pdf");
    rmSync(pdf);
    // A pipe with no writer holds an open that waits for one, so it must be refused unopened.
    execFileSync("mkfifo", [pdf]);
    await assert.rejects(() => savedPdf(workspace, folder, id), /no file/);
  }));
