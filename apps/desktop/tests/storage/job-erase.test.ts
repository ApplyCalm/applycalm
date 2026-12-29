// The delete of an application with its files, also while an export copies them (ARCHITECTURE §6.1).
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { test } from "node:test";
import {
  addApplication,
  applicationFolder,
  listApplications,
  recordJob,
} from "@applycalm/core/applications";
import { stagedAt } from "@applycalm/core/pack";
import { createFileWriters } from "../../src/main/file-writers.ts";
import { eraseJob } from "../../src/main/job-erase.ts";
import { withRecordingsStill } from "../../src/main/recording-files.ts";
import { exportMarked } from "../../src/main/workspace-export.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { tempFolder } from "../temp-folder.ts";
import { exportedAround, longEnough } from "./export-setup.ts";

/** A workspace with an application whose job is saved, and what deletes it. */
async function withJob() {
  const folder = join(tempFolder("job-erase"), "workspace");
  const workspace = openWorkspace(folder);
  const id = await workspace(
    addApplication({
      company: "Rihla Maps",
      roleTitle: "Editor",
      location: null,
      sourceUrl: "https://jobs.example.com/2",
      status: "needs_you",
    }),
  );
  await workspace(
    recordJob(folder, id, {
      company: "Rihla Maps",
      role: "Editor",
      description: "Edits city maps.",
      language: "en",
    }),
  );
  const erasing = () =>
    eraseJob(
      {
        workspace,
        folder,
        writers: createFileWriters(),
        held: { betweenNotes: (step) => step() },
        failed: assert.ifError,
      },
      id,
      join(folder, "downloading", "deleted"),
    );
  return { folder, workspace, id, erasing };
}

for (const when of ["before", "after"] as const)
  void test(`an application deleted ${when} an export copies the database is in the copy whole, or not at all`, async () => {
    const { folder, workspace, id, erasing } = await withJob();
    const place = await workspace(applicationFolder(id));
    assert.ok(place !== null && existsSync(join(folder, place, "job.md")));
    const copy = await exportedAround({ workspace, folder }, when, erasing);
    const named = (await openWorkspace(copy)(listApplications)).length === 1;
    assert.equal(existsSync(join(copy, place, "job.md")), named);
    assert.equal(existsSync(join(folder, place)), false);
    assert.equal((await workspace(listApplications)).length, 0);
  });

void test("an export leaves out a text that was refused and could not be removed", async () => {
  const { folder, workspace, id } = await withJob();
  const place = join(folder, (await workspace(applicationFolder(id))) ?? "");
  writeFileSync(stagedAt(join(place, "email.json")), "The words that were refused.");
  writeFileSync(join(place, "email.json"), "The words that were kept.");
  // A site names a download as it likes, also as such a text.
  const downloads = join(place, "downloads");
  mkdirSync(downloads);
  const kept = ["email.json.0123456789abcdef.tmp", "report.0123456789abcdef.tmp"];
  for (const name of kept) writeFileSync(join(downloads, name), "A file the site gave.");
  const copies = join(folder, "..", "copies");
  mkdirSync(copies);
  const copy = await exportMarked({ workspace, folder, failed: assert.ifError }, copies);
  const names = readdirSync(join(copy, "applications"), { recursive: true });
  const files = names.map((name) => basename(String(name))).filter((name) => name.includes("."));
  assert.deepEqual(files.toSorted(), ["email.json", "job.md", ...kept].toSorted());
});

void test("an application is deleted at once while an export waits for a recording", async () => {
  const { folder, workspace, erasing } = await withJob();
  const places = join(folder, "..", "copies");
  mkdirSync(places);
  const written = Promise.withResolvers<void>();
  const recording = withRecordingsStill(() => written.promise);
  const exporting = exportMarked({ workspace, folder, failed: assert.ifError }, places);
  await longEnough(workspace, folder, () => false);
  let over = false;
  const deleting = erasing().then(() => void (over = true));
  await longEnough(workspace, folder, () => over);
  const waited = !over;
  written.resolve();
  await Promise.all([recording, exporting, deleting]);
  assert.equal(waited, false);
});
