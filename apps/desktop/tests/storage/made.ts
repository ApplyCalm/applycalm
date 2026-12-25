// An application by email whose draft stands ready, for the tests of what a phone hears of it.
import { addApplication, recordJob } from "@applycalm/core/applications";
import { keepEmailDraft } from "@applycalm/core/pack";
import { endRun, proposeRoute, startRun } from "@applycalm/core/runs";
import { approveTailoring, keepTailoring } from "@applycalm/core/tailor";
import type { Workspace } from "../../src/main/workspace.ts";
import { addSupportCv, choose, JOB, LINK } from "./approved-fill.ts";

export async function emailMade(workspace: Workspace, folder: string) {
  const row = { company: null, roleTitle: null, location: null, sourceUrl: LINK };
  const application = await workspace(addApplication({ ...row, status: "in_progress" }));
  await workspace(recordJob(folder, application, JOB));
  const cv = await addSupportCv(workspace);
  const run = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(run, { kind: "email", evidence: "The posting gives an address." }));
  await choose(workspace, application, run, cv);
  await workspace(keepTailoring(run, []));
  await workspace(approveTailoring(application, [], "resume.pdf"));
  const draft = { to: "jobs@orchard-lane.example", subject: "Support", body: "My CV is attached." };
  await workspace(keepEmailDraft(folder, run, draft));
  await workspace(endRun(run, "ended"));
  return { application, run };
}
