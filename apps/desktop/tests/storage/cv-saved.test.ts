// The CV an application sent, read back from its folder for the record (PROGRESS, Questions 25).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  addApplication,
  ApplicationNotFound,
  applicationFolder,
  recordJob,
} from "@applycalm/core/applications";
import { savedPrint } from "../../src/main/cv-saved.ts";
import { openWorkspace } from "../../src/main/workspace.ts";

// Each test's database, in a folder of the build output that git ignores (AGENTS.md, rule 1).
const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "storage-tests");
mkdirSync(runs, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const ORCHARD = {
  company: null,
  roleTitle: null,
  location: "Leeds",
  sourceUrl: "https://jobs.example.com/orchard-lane/support",
  status: "in_progress" as const,
};
const JOB = {
  company: "Orchard Lane",
  role: "Support Engineer",
  description: "Orchard Lane plans the volunteers of community gardens.",
  fit: { strengths: [], gaps: [] },
};
const PRINTED = {
  language: "en",
  direction: "ltr",
  name: "Rana Saleh",
  title: "Support engineer",
  contact: ["rana@example.com"],
  summary: "Support engineer who answers the gardeners of Orchard Lane.",
  skillsHeading: "Skills",
  skills: ["SQL"],
  sections: [
    {
      heading: "Experience",
      entries: [
        {
          title: "Support engineer",
          org: "Fernway",
          dates: "2021 to now",
          bullets: ["Ran the help desk."],
        },
      ],
    },
  ],
};
const CARD = { language: "en", name: "Rana Saleh", headline: "Support engineer", sections: [] };

/** A workspace with one application whose job is recorded, so it has a folder, and that folder. */
async function withFolder() {
  const folder = mkdtempSync(join(runs, "cv-saved-"));
  const workspace = openWorkspace(folder);
  const id = await workspace(addApplication(ORCHARD));
  await workspace(recordJob(folder, id, JOB));
  const dir = await workspace(applicationFolder(id));
  if (dir === null) throw new Error("Recording the job made no folder");
  return { folder, workspace, id, at: join(folder, dir) };
}

void test("an application's saved CV is the CV as Approve CV printed it", async () => {
  const { folder, workspace, id, at } = await withFolder();
  writeFileSync(join(at, "resume.json"), JSON.stringify({ printed: PRINTED, card: CARD }));
  assert.deepEqual(await savedPrint(workspace, folder, id), PRINTED);
});

void test("an application with no saved CV, or a broken one, fails", async () => {
  const { folder, workspace, id, at } = await withFolder();
  await assert.rejects(savedPrint(workspace, folder, id), { code: "ENOENT" });
  writeFileSync(join(at, "resume.json"), JSON.stringify({ printed: { name: "Rana" }, card: CARD }));
  await assert.rejects(savedPrint(workspace, folder, id));
});

void test("an application that is not there has no saved CV", async () => {
  const { folder, workspace } = await withFolder();
  await assert.rejects(savedPrint(workspace, folder, 9), new ApplicationNotFound({ id: 9 }));
});
