// Applications without a form, or with a job board's, for the tests of what a phone hears of them.
import { addApplication, recordJob } from "@applycalm/core/applications";
import { keepEmailDraft } from "@applycalm/core/pack";
import { endRun, proposeRoute, type RouteProposal, startRun } from "@applycalm/core/runs";
import { approveTailoring, keepTailoring } from "@applycalm/core/tailor";
import type { Workspace } from "../../src/main/workspace.ts";
import { addSupportCv, choose, JOB, LINK } from "./approved-fill.ts";

/** An application whose agent found how to apply, and the run that did. */
export async function routed(workspace: Workspace, folder: string, route: RouteProposal) {
  const row = { company: null, roleTitle: null, location: null, sourceUrl: LINK };
  const application = await workspace(addApplication({ ...row, status: "in_progress" }));
  await workspace(recordJob(folder, application, JOB));
  const run = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(run, route));
  return { application, run };
}

/** An application by email whose draft stands ready. */
export async function emailMade(workspace: Workspace, folder: string) {
  const cv = await addSupportCv(workspace);
  const route = { kind: "email", evidence: "The posting gives an address." } as const;
  const { application, run } = await routed(workspace, folder, route);
  await choose(workspace, application, run, cv);
  await workspace(keepTailoring(run, []));
  await workspace(approveTailoring(application, [], "resume.pdf"));
  const draft = { to: "jobs@orchard-lane.example", subject: "Support", body: "My CV is attached." };
  await workspace(keepEmailDraft(folder, run, draft));
  await workspace(endRun(run, "ended"));
  return { application, run };
}
