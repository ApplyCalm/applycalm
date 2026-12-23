// The CV an application sent, read back from its folder for the record (PROGRESS, Questions 25).
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  addApplication,
  ApplicationNotFound,
  applicationFolder,
  recordJob,
} from "@applycalm/core/applications";
import { savedCard, savedPrint } from "../../src/main/cv-saved.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

const runs = testFolder("cv-saved");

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
  language: "en",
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
  // PRINTED names no template, as a file from before there was a choice of one.
  assert.deepEqual(await savedPrint(workspace, folder, id), {
    ...PRINTED,
    template: "clean-classic",
  });
  const kept = { ...PRINTED, template: "modern" };
  writeFileSync(join(at, "resume.json"), JSON.stringify({ printed: kept, card: CARD }));
  assert.deepEqual(await savedPrint(workspace, folder, id), kept);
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

void test("the approved card of a CV whose file is gone is none, so its application opens, and a broken file fails", async () => {
  const { folder, workspace, id, at } = await withFolder();
  assert.equal(await savedCard(workspace, folder, id), null);
  writeFileSync(join(at, "resume.json"), JSON.stringify({ printed: PRINTED, card: CARD }));
  assert.deepEqual(await savedCard(workspace, folder, id), CARD);
  writeFileSync(join(at, "resume.json"), "{");
  await assert.rejects(savedCard(workspace, folder, id));
});
