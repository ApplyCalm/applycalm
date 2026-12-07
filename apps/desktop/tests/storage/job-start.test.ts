// What a job link the person sent starts (ARCHITECTURE §5, step 1): a link on LinkedIn or Indeed
// starts a run as any other link, and text that is no link starts nothing.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { listApplications } from "@applycalm/core/applications";
import { linkToRun, startJob } from "../../src/main/job-start.ts";
import { openWorkspace } from "../../src/main/workspace.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINKS = [
  "https://orchard-lane.example/careers/support",
  "https://www.linkedin.com/jobs/view/4012345678",
  "https://uk.indeed.com/viewjob?jk=1a2b3c",
];

void test("a link on LinkedIn or Indeed starts an application and its first turn, as any other", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-start-"));
  try {
    const workspace = openWorkspace(folder);
    const turns: string[] = [];
    const next = {
      workspace,
      folder,
      changed: () => undefined,
      playbooks: [],
      // The turn ends badly here, so nothing follows it.
      runTurn: async (scope: { readonly link: string }) => {
        turns.push(scope.link);
        return false;
      },
      runIfIdle: async () => false,
    };
    for (const link of LINKS) assert.equal((await startJob(next, ` ${link} `)).kind, "started");
    assert.deepEqual(turns, LINKS);
    const kept = await workspace(listApplications);
    assert.deepEqual(new Set(kept.map((row) => row.sourceUrl)), new Set(LINKS));
    assert.deepEqual(
      kept.map((row) => row.status),
      ["in_progress", "in_progress", "in_progress"],
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("text that is no link starts nothing", () => {
  assert.deepEqual(linkToRun("Orchard Lane, support engineer"), { kind: "notLink" });
  assert.deepEqual(linkToRun("file:///Users/rana/cv.pdf"), { kind: "notLink" });
});
