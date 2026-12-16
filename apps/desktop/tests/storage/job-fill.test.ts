// A fill turn's moves keep to the form it started on (ARCHITECTURE §4.4): once the person takes
// that form's host back during the turn, its moves are refused as taken back, even while a host
// they confirmed before is still held (council of fill-goes-on).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { decideNavigate } from "@applycalm/browser-engine/guard/navigate";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { addEntry } from "@applycalm/core/profile";
import {
  answerSite,
  askSite,
  endRun,
  listConfirmedSites,
  proposeRoute,
  revokeConfirmedSite,
  startRun,
} from "@applycalm/core/runs";
import { approveTailoring, keepTailoring } from "@applycalm/core/tailor";
import { fillingTurn } from "../../src/main/job-fill.ts";
import type { NextTurns } from "../../src/main/job-next.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://jobs.example.com/orchard-lane/support";
const ORCHARD = "https://apply.orchard-lane.example/jobs/123/apply";
const BIRCH = "https://careers.birch-mill.example/apply/7";
const JOB = {
  company: "Orchard Lane",
  role: "Support Engineer",
  description: "Orchard Lane answers the questions of the growers who use its planting app.",
};
const ENTRY = {
  type: "role" as const,
  org: "Lumen Atlas",
  title: "Support Engineer",
  startDate: "2021-03",
  endDate: null,
  bullets: ["Answered the questions of 400 couriers a week"],
  skills: ["Support"],
  useInCvs: true,
  roleId: null,
};

/** A run that proposes the employer's form at `url` and that the person confirms. */
async function confirm(workspace: Workspace, application: number, url: string) {
  const run = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(run, { kind: "employer_site", url, evidence: "Its careers page." }));
  const domain = new URL(url).hostname;
  await workspace(askSite(run, domain));
  await workspace(answerSite(application, { domain, confirmed: true }));
  await workspace(endRun(run, "ended"));
}

/** The application's CV proposed, chosen, tailored and approved. */
async function approve(workspace: Workspace, application: number) {
  const entry = await workspace(addEntry(ENTRY));
  const cv = await workspace(
    addCv({
      name: "Support",
      language: "en",
      title: "Support engineer",
      summary: "Support engineer who answers growers.",
      entryIds: [entry],
      template: "clean-classic",
    }),
  );
  const run = await workspace(startRun(application, "codex"));
  await workspace(
    proposeCv(run, { cv, reasons: ["It shows support"], fit: { strengths: [], gaps: [] } }),
  );
  await workspace(chooseCv(application, cv));
  await workspace(keepTailoring(run, []));
  await workspace(approveTailoring(application, [], "resume.pdf"));
  await workspace(endRun(run, "ended"));
}

void test("a fill turn whose form's host the person took back refuses its moves as taken back, with an older host held", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-fill-"));
  try {
    const workspace = openWorkspace(folder);
    const application = await workspace(
      addApplication({
        company: null,
        roleTitle: null,
        location: null,
        sourceUrl: LINK,
        status: "in_progress",
      }),
    );
    await workspace(recordJob(folder, application, JOB));
    await confirm(workspace, application, ORCHARD);
    await confirm(workspace, application, BIRCH);
    await approve(workspace, application);
    const next: NextTurns = {
      workspace,
      folder,
      changed: () => undefined,
      playbooks: [],
      appLanguage: () => "en",
      runTurn: () => Promise.resolve(false),
      runIfIdle: () => Promise.resolve(false),
    };
    const { fillSite } = await fillingTurn(next, application, LINK);
    assert.equal((await fillSite?.())?.form, BIRCH);
    // The person takes Birch's host back in Settings while the agent fills its form.
    const rows = await workspace(listConfirmedSites);
    const birch = rows.find((row) => row.domain === "careers.birch-mill.example");
    assert.ok(birch);
    await workspace(revokeConfirmedSite(birch.id));
    const filling = await fillSite?.();
    assert.ok(filling);
    assert.deepEqual(filling, { sites: [ORCHARD], form: BIRCH });
    const page = { jobLink: LINK, links: new Map<string, string>(), namedHosts: [], filling };
    assert.deepEqual(decideNavigate({ kind: "confirmed-form" }, page), {
      verdict: "refuse",
      reason: "form_taken_back",
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
