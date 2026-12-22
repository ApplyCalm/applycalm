// The CVs an application's cards show once the person removed one of them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { proposeCv } from "@applycalm/core/fit";
import { removeCv } from "@applycalm/core/remove-cv";
import { proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import { cvsOfJob } from "../../src/main/job-cvs.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const CV = {
  language: "en",
  title: "Support engineer",
  summary: "Support engineer who answers growers.",
  entryIds: [],
  template: "clean-classic",
};
const JOB = {
  company: "Orchard Lane",
  role: "Support Engineer",
  description: "Orchard Lane answers the questions of the growers who use its planting app.",
  language: "en",
};
const APPLICATION = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/orchard-lane/support",
  status: "in_progress" as const,
};
const shown = (id: number, name: string) => ({
  id: String(id),
  name,
  language: "en",
  title: "Support engineer",
});

/** An application of a recorded job, which goes no further than the employer's own site. */
async function applicationIn(workspace: Workspace, folder: string) {
  const application = await workspace(addApplication(APPLICATION));
  await workspace(recordJob(folder, application, JOB));
  const run = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(run, { kind: "board_only", evidence: "Only a board lists it." }));
  const cvs = async () => await workspace(cvsOfJob(await workspace(runsOf(application))));
  return { run, cvs };
}

void test("a card keeps the name of a removed CV its application names, marked as removed", async () => {
  const folder = testFolder("job-cvs");
  const workspace = openWorkspace(folder);
  const proposed = await applicationIn(workspace, folder);
  const other = await applicationIn(workspace, folder);
  const support = await workspace(addCv({ ...CV, name: "Support" }));
  const growers = await workspace(addCv({ ...CV, name: "Growers" }));
  const fit = { strengths: [], gaps: [] };
  await workspace(proposeCv(proposed.run, { cv: support, reasons: ["It shows support"], fit }));
  await workspace(removeCv(support));
  const byName = async (cvs: typeof other.cvs) =>
    (await cvs()).toSorted((one, two) => two.name.localeCompare(one.name));
  assert.deepEqual(await byName(proposed.cvs), [
    { ...shown(support, "Support"), removed: true },
    shown(growers, "Growers"),
  ]);
  assert.deepEqual(await byName(other.cvs), [shown(growers, "Growers")]);
});
