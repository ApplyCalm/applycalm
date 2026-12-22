// A quit that comes while the read after a turn is held (Next 94), for tab-answer.ts.
import assert from "node:assert/strict";
import { statusOf } from "@applycalm/core/applications";
import type { JobRuns } from "../../src/main/job-run.ts";
import type { Workspace } from "../../src/main/workspace.ts";

interface HeldRead {
  readonly jobs: Pick<JobRuns, "quit">;
  readonly application: number;
  /** The workspace itself, which no hold keeps waiting. */
  readonly workspace: Workspace;
  readonly release: PromiseWithResolvers<void>;
}

/** Quits while the read is held, and lets the read go only once the quit is seen to wait for it. */
export async function quitDuringRead({ jobs, application, workspace, release }: HeldRead) {
  const quitting = jobs.quit();
  const first = await Promise.race([
    quitting.then(() => "quit"),
    workspace(statusOf(application)).then(() => "still waits"),
  ]);
  assert.equal(first, "still waits", "Quit must wait for the read after the turn");
  release.resolve();
  await quitting;
}
