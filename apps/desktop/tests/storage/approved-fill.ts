import type { SendEnd } from "@applycalm/browser-engine/send-watch";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { addEntry } from "@applycalm/core/profile";
import { askSite, endRun, proposeRoute, startRun } from "@applycalm/core/runs";
import { approveTailoring, keepTailoring } from "@applycalm/core/tailor";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";
import type { Workspace } from "../../src/main/workspace.ts";

// Made-up data only (AGENTS.md, rule 8).
export const LINK = "https://jobs.example.com/orchard-lane/support";
export const ORCHARD = "https://apply.orchard-lane.example/jobs/123/apply";
/** A form of the same employer, and what the browser tells once the person's send of it arrived. */
export const FORM = "https://apply.orchard-lane.example/jobs/4567890/apply";
export const ARRIVED: SendEnd = {
  outcome: "applied",
  site: "apply.orchard-lane.example",
  from: [FORM],
  shownAt: [FORM],
  held: [],
};
export const JOB = {
  company: "Orchard Lane",
  role: "Support Engineer",
  description: "Orchard Lane answers the questions of the growers who use its planting app.",
  language: "en",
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
export async function confirm(workspace: Workspace, application: number, url: string) {
  const run = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(run, { kind: "employer_site", url, evidence: "Its careers page." }));
  const domain = new URL(url).hostname;
  await workspace(askSite(run, domain));
  await workspace(answerCard(application, { domain, confirmed: true }));
  await workspace(endRun(run, "ended"));
}

/** Adds the person's one CV. */
export async function addSupportCv(workspace: Workspace) {
  const entry = await workspace(addEntry(ENTRY));
  return workspace(
    addCv({
      name: "Support",
      language: "en",
      title: "Support engineer",
      summary: "Support engineer who answers growers.",
      entryIds: [entry],
      template: "clean-classic",
    }),
  );
}

/** Proposes `cv` in `run`, and makes the person's choice of it. */
export async function choose(workspace: Workspace, application: number, run: number, cv: number) {
  await workspace(
    proposeCv(run, { cv, reasons: ["It shows support"], fit: { strengths: [], gaps: [] } }),
  );
  await workspace(chooseCv(application, cv, "en"));
}

/** The application's CV proposed, chosen, tailored and approved. */
async function approve(workspace: Workspace, application: number) {
  const cv = await addSupportCv(workspace);
  const run = await workspace(startRun(application, "codex"));
  await choose(workspace, application, run, cv);
  await workspace(keepTailoring(run, []));
  await workspace(approveTailoring(application, [], "resume.pdf"));
  await workspace(endRun(run, "ended"));
}

export async function approvedFill(workspace: Workspace, folder: string, forms: readonly string[]) {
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
  for (const form of forms) await confirm(workspace, application, form);
  await approve(workspace, application);
  return application;
}

/** An application whose fill failed, so the page and the phone have Try again. */
export async function failedFill(workspace: Workspace, folder: string): Promise<number> {
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  const fill = await workspace(startRun(application, "codex"));
  await workspace(endRun(fill, "failed", { kind: "ended", reason: "stopped" }));
  return application;
}
