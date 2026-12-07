// The turn an application is due (ARCHITECTURE §5): a job on LinkedIn or Indeed runs its job turn
// as one on any other site.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { goOn } from "../../src/main/job-next.ts";
import { openWorkspace } from "../../src/main/workspace.ts";

// Made-up data only (AGENTS.md, rule 8).
void test("an application whose job is on LinkedIn runs its job turn as any other", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-next-"));
  try {
    const workspace = openWorkspace(folder);
    const link = "https://www.linkedin.com/jobs/view/987654";
    const application = await workspace(
      addApplication({
        company: null,
        roleTitle: "Staff Engineer",
        location: null,
        sourceUrl: link,
        status: "in_progress",
      }),
    );
    const ran: string[] = [];
    await goOn(
      {
        workspace,
        folder,
        changed: () => undefined,
        playbooks: [],
        // The turn ends badly here, so nothing follows it.
        runTurn: async (scope) => {
          ran.push(scope.link);
          return false;
        },
        runIfIdle: async () => false,
      },
      application,
      link,
    );
    assert.deepEqual(ran, [link]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
