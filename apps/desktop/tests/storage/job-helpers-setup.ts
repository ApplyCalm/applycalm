// The workspace and the runner that the tests of `job-helpers.ts` start from.
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addApplication } from "@applycalm/core/applications";
import { helpersOf } from "@applycalm/core/helpers";
import { startRun } from "@applycalm/core/runs";
import { type FakeEnd, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { helperTarget, recipientOf } from "../../src/main/helper-targets.ts";
import { createHelperRunner, type HelperRunnerOptions } from "../../src/main/job-helpers.ts";
import type { RunAgent } from "../../src/main/run-agent.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { ownCodexOnly } from "./targets.ts";

export const NO_PROVIDERS = {
  read: async () => undefined,
  recipient: async (agent: RunAgent) => ({ to: recipientOf(agent) }),
};
const APP = {
  company: "Harbor Grid",
  roleTitle: "Staff UI Engineer",
  location: null,
  sourceUrl: "https://jobs.example.com/harbor-grid/staff-ui",
  status: "in_progress" as const,
};

const OWN: RunAgent = {
  account: null,
  name: null,
  home: undefined,
  providerFile: "",
  model: null,
  effort: null,
  serviceTier: null,
};
/** The agent of a turn: the person's own Codex, unless `change` names another. */
export const agentWith = (change: Partial<RunAgent> = {}): RunAgent => ({ ...OWN, ...change });

interface Context {
  root: string;
  runsDir: string;
  workspace: ReturnType<typeof openWorkspace>;
  app: number;
  parentRun: number;
}

/** A runner whose helpers wait until they are stopped, unless `change` says otherwise. */
export const runnerIn = (
  { root, runsDir, workspace, app, parentRun }: Context,
  change: Partial<HelperRunnerOptions> = {},
) =>
  createHelperRunner({
    workspace,
    folder: root,
    runs: runsDir,
    agent: agentWith(),
    target: (asked) =>
      helperTarget(
        { ...ownCodexOnly, agentOf: () => agentWith() },
        change.agent ?? agentWith(),
        asked,
      ),
    harness: () => fakeHarness([], { waits: true }),
    providers: NO_PROVIDERS,
    cleanupFailed: (error) => {
      throw error;
    },
    application: app,
    parentRun,
    ended: new AbortController().signal,
    ...change,
  });

export async function withHelperWorkspace(
  prefix: string,
  body: (ctx: Context) => Promise<void>,
  harness = "codex",
) {
  const root = mkdtempSync(join(tmpdir(), `${prefix}-`));
  const runsDir = mkdtempSync(join(tmpdir(), `${prefix}-runs-`));
  const workspace = openWorkspace(root);
  try {
    const app = await workspace(addApplication(APP));
    const parentRun = await workspace(startRun(app, harness));
    await body({ root, runsDir, workspace, app, parentRun });
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(runsDir, { recursive: true, force: true });
  }
}

/** How each helper of `app` stands, the first asked first. */
export const statesIn = async (workspace: ReturnType<typeof openWorkspace>, app: number) =>
  (await workspace(helpersOf(app))).map(({ state }) => state);

/**
 * A harness that ends as `end` says, with `began` called as its helper's clean-up begins: the tool
 * server first drops the connection held here. The folder is full, so the rest takes longer.
 */
export function heardCleaning(end: FakeEnd, began: () => void): Harness<Error> {
  let opened: Promise<unknown> | undefined;
  const made = fakeHarness([], end, async () => {
    await opened;
  });
  return {
    ...made,
    runTurn: (turn) => {
      for (let at = 0; at < 500; at += 1) mkdirSync(join(turn.cwd, `${at}`));
      const held = connect(Number(new URL(turn.server.url).port), "127.0.0.1").resume();
      opened = once(held, "connect");
      held.once("close", began);
      return made.runTurn(turn);
    },
  };
}
