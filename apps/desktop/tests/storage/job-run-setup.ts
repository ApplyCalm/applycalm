// An application with a link and what its runs are made from, for the tests of how a run ends.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Layer, ManagedRuntime } from "effect";
import type { JobRunOptions } from "../../src/main/job-run.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { ownCodexOnly } from "./targets.ts";

export async function setup(
  workspace: Workspace,
  folder: string,
  harness: JobRunOptions["harness"],
) {
  const link = "https://orchard-lane.example/jobs/1";
  const application = await workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: link,
      status: "in_progress",
    }),
  );
  const options: JobRunOptions = {
    takeFailed: (error) => {
      throw error;
    },
    cleanupFailed: (error) => {
      throw error;
    },
    workspace,
    folder,
    runs: folder,
    harness,
    targets: ownCodexOnly,
    agentOf: (pick) => runAgent(folder, { language: "en", appearance: "light" }, pick),
    tab: () => assert.fail("This turn has no browser tools"),
    changed: (id) => assert.equal(id, application),
    playbooks: [],
    heldForms: () => new Set(),
    appLanguage: () => "en",
  };
  return { options, application, link };
}

/** Runs `body` in a folder of its own named after `name`, which goes as soon as it ends. */
export async function inFolder<A>(name: string, body: (folder: string) => Promise<A>): Promise<A> {
  const folder = mkdtempSync(join(tmpdir(), `applycalm-${name}-`));
  try {
    return await body(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

export const inWorkspace = <A>(body: (workspace: Workspace, folder: string) => Promise<A>) =>
  inFolder("job-run", async (folder) => {
    const runtime = ManagedRuntime.make(storageLayer(folder));
    try {
      return await body((effect) => runtime.runPromise(effect), folder);
    } finally {
      await runtime.dispose();
    }
  });

export const words = (url: string) =>
  jobTurn(url, { messages: [], newMessages: [], appLanguage: "en" });

export const emptyServer = () => serveTools(Layer.empty);
