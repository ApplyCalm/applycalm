// Showing an application's saved CV PDF in the file manager (Next 27; PRD §5).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { showCvFile } from "../../src/main/cv-saved.ts";
import { openWorkspace } from "../../src/main/workspace.ts";

async function inFolder<A>(body: (folder: string) => Promise<A>): Promise<A> {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-cv-file-"));
  try {
    return await body(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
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
        fit: { strengths: ["Good fit"], gaps: [] },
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
