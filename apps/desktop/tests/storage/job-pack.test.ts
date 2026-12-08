// Desktop main-process helpers for Journey C prepared packs and email drafts: verifies mailto
// opening reads only the stored draft from SQLite and refuses applications without a draft.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { keepEmailDraft } from "@applycalm/core/pack";
import { addEntry } from "@applycalm/core/profile";
import { endRun, proposeRoute, startRun } from "@applycalm/core/runs";
import { approveTailoring, keepTailoring } from "@applycalm/core/tailor";
import { openEmailDraft } from "../../src/main/job-pack.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";

// Made-up data only (AGENTS.md, rule 8).
const JOB = {
  company: "Cedar Loom",
  role: "Frontend Engineer",
  description: "Email careers@cedarloom.example with your CV.",
};
const ENTRY = {
  type: "role" as const,
  org: "Harbor Grid",
  title: "Frontend Engineer",
  startDate: "2022-01",
  endDate: null,
  bullets: ["Built accessible UI components"],
  skills: ["TypeScript"],
  useInCvs: true,
  roleId: null,
};

async function setupEmailApp(folder: string, workspace: Workspace): Promise<number> {
  const application = await workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: "https://jobs.example.com/cedar-loom/frontend",
      status: "in_progress",
    }),
  );
  await workspace(recordJob(folder, application, JOB));
  const entry = await workspace(addEntry(ENTRY));
  const cv = await workspace(
    addCv({
      name: "Frontend CV",
      language: "en",
      title: "Frontend engineer",
      summary: "Frontend engineer.",
      entryIds: [entry],
      template: "clean-classic",
    }),
  );
  const first = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(first, { kind: "email", evidence: "Posting gives email." }));
  await workspace(
    proposeCv(first, { cv, reasons: ["Fits"], fit: { strengths: ["TypeScript"], gaps: [] } }),
  );
  await workspace(chooseCv(application, cv));
  await workspace(keepTailoring(first, []));
  await workspace(approveTailoring(application, [], "resume.pdf"));
  await workspace(endRun(first, "ended"));
  return application;
}

void test("openEmailDraft builds a safe mailto URL from SQLite and refuses missing drafts", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-pack-"));
  const workspace = openWorkspace(folder);
  try {
    const application = await setupEmailApp(folder, workspace);
    const opened: string[] = [];
    const copied: string[] = [];
    const openExternal = async (url: string) => {
      opened.push(url);
    };
    await assert.rejects(() =>
      openEmailDraft(workspace, application, openExternal, (t) => void copied.push(t)),
    );
    assert.equal(opened.length, 0);

    const emailRun = await workspace(startRun(application, "codex"));
    await workspace(
      keepEmailDraft(folder, emailRun, {
        to: "careers@cedarloom.example",
        subject: "Application: Frontend Engineer",
        body: "Hello team, please find my CV attached.",
      }),
    );
    const result = await openEmailDraft(
      workspace,
      application,
      openExternal,
      (t) => void copied.push(t),
    );
    assert.deepEqual(result, { bodyCopied: false });
    assert.deepEqual(copied, []);
    assert.deepEqual(opened, [
      "mailto:careers@cedarloom.example?subject=Application%3A%20Frontend%20Engineer&body=Hello%20team%2C%20please%20find%20my%20CV%20attached.",
    ]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
