// When the fallback agent of Settings stands in for one at its usage limit, and that it gets an
// application only by the person's press. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { agentChoiceOf } from "@applycalm/core/agent-choices";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { changeSearchAgent } from "@applycalm/core/search-agents";
import { addSearch } from "@applycalm/core/searches";
import { startShown } from "../../src/main/job-start.ts";
import { fallbackShown } from "../../src/main/job-view.ts";
import { agentUsed, runAgent } from "../../src/main/run-agent.ts";
import {
  choiceOfFallback,
  chosenFallback,
  goOnWith,
  type StandIns,
  standInOf,
} from "../../src/main/stand-in.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Agent } from "../../src/shared/job.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const HOUR = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const OWN: Agent = { account: null, model: null, effort: null, serviceTier: null };
const CLAUDE: Agent = { ...OWN, cli: "claude", model: "claude/opus", effort: "high" };
const GROK: Agent = { ...OWN, cli: "grok", model: "grok/sample" };
const WORK = { id: "codex-0d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07", name: "Work" };
const CODEX: Settings = { language: "en", appearance: "light", codexAccounts: [WORK] };
const WITH_CLAUDE: Settings = { ...CODEX, fallback: CLAUDE };
const NAMED = { ...CLAUDE, accountName: null };

/** A run of `application` on `agent`, which ended at a limit that resets at `resetsAt`, or worked. */
async function ran(workspace: Workspace, application: number, agent: Agent, resetsAt?: string) {
  const run = await workspace(startRun(application, "codex"));
  const as = runAgent("", CODEX, choiceOfFallback(agent));
  await workspace(addRunEvent(run, agentUsed(as)));
  if (resetsAt === undefined) await workspace(endRun(run, "ended"));
  else await workspace(endRun(run, "failed", { kind: "ended", reason: "usageLimit", resetsAt }));
  return run;
}

const servicesOf = (
  workspace: Workspace,
  settings: Settings,
  more: Partial<StandIns> = {},
): StandIns => ({
  workspace,
  settings: () => settings,
  agentOf: (pick) => runAgent("", settings, pick),
  heard: () => [],
  ...more,
});

/** One application whose last run on the default agent met a limit that resets in three hours. */
const limited = (
  body: (made: {
    workspace: Workspace;
    application: number;
    run: number;
    reset: string;
  }) => Promise<void>,
) =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await setup(workspace, folder, () => assert.fail("no turn runs here"));
    const reset = inHours(3);
    await body({
      workspace,
      application,
      run: await ran(workspace, application, OWN, reset),
      reset,
    });
  });

void test("without a fallback agent nothing stands in", () =>
  limited(async ({ workspace, application }) => {
    const services = servicesOf(workspace, CODEX);
    assert.equal(await standInOf(services, null), null);
    assert.deepEqual(await fallbackShown(services, await workspace(storedJob(application))), {});
  }));

void test("the fallback agent stands in until the reset of the limit a run met", () =>
  limited(async ({ workspace, application, reset }) => {
    const services = servicesOf(workspace, WITH_CLAUDE);
    assert.deepEqual(await standInOf(services, null), {
      agent: { ...OWN, accountName: null },
      fallback: NAMED,
      resetsAt: reset,
    });
    // A run that did its work since shows that the account has some of its limit left.
    await ran(workspace, application, OWN);
    assert.equal(await standInOf(services, null), null);
    await ran(workspace, application, OWN, inHours(-1));
    assert.equal(await standInOf(services, null), null);
  }));

const signedInSince = async () => true;

void test("a new sign-in ends what is known of the limit", () =>
  limited(async ({ workspace }) => {
    assert.equal(
      await standInOf(servicesOf(workspace, WITH_CLAUDE, { signedInSince }), null),
      null,
    );
  }));

void test("a limit the agent told of as it worked counts, and one with some left does not", () =>
  inWorkspace(async (workspace) => {
    const resetsAt = inHours(2);
    const told = (usedPercent: number) =>
      standInOf(
        servicesOf(workspace, WITH_CLAUDE, {
          heard: () => [
            {
              provider: "codex",
              account: null,
              windows: [{ minutes: 300, usedPercent, resetsAt, heardAt: inHours(0) }],
            },
          ],
        }),
        null,
      );
    assert.equal((await told(100))?.resetsAt, resetsAt);
    assert.equal(await told(99.6), null);
  }));

void test("a fallback agent at a limit of its own, on the same one or on a removed account does not stand in", () =>
  limited(async ({ workspace, application }) => {
    const stands = (fallback: Agent) =>
      standInOf(servicesOf(workspace, { ...CODEX, fallback }), null);
    assert.equal(await stands({ ...OWN, model: "gpt-made-up" }), null);
    assert.equal((await stands({ ...OWN, account: WORK.id }))?.fallback.accountName, "Work");
    const gone = "codex-1d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07";
    assert.equal(await stands({ ...OWN, account: gone }), null);
    await ran(workspace, application, CLAUDE, inHours(1));
    assert.equal(await stands(CLAUDE), null);
  }));

void test("a job search is asked about its own agent", () =>
  limited(async ({ workspace }) => {
    const search = await workspace(addSearch("Backend roles, remote"));
    await workspace(changeSearchAgent(search, {}, () => choiceOfFallback(GROK)));
    const services = servicesOf(workspace, WITH_CLAUDE);
    assert.equal(await standInOf(services, String(search)), null);
    assert.notEqual(await standInOf(services, null), null);
  }));

void test("the end at a limit offers the fallback agent, but not one that needs a link there is none of", () =>
  limited(async ({ workspace, application }) => {
    const job = await workspace(storedJob(application));
    const offered = (fallback: Agent, stored = job) =>
      fallbackShown(servicesOf(workspace, { ...CODEX, fallback }), stored);
    assert.deepEqual(await offered(CLAUDE), { limitFallback: NAMED });
    const unlinked = { ...job, application: { ...job.application, sourceUrl: null } };
    assert.deepEqual(await offered(CLAUDE, unlinked), { limitFallback: NAMED });
    assert.deepEqual(await offered(GROK, unlinked), {});
    await ran(workspace, application, OWN);
    assert.deepEqual(await offered(CLAUDE, await workspace(storedJob(application))), {});
  }));

void test("the press gives the application to the agent it named, and to no other", () =>
  limited(async ({ workspace, application, run }) => {
    const ask = { application: String(application), run, fallback: CLAUDE };
    const pick = async () => workspace(agentChoiceOf(application));
    // Settings names another by now, or none.
    for (const settings of [{ ...CODEX, fallback: GROK }, CODEX])
      assert.equal(await goOnWith(servicesOf(workspace, settings), ask), false);
    assert.equal(await pick(), undefined);
    const services = servicesOf(workspace, WITH_CLAUDE);
    assert.equal(await goOnWith(services, ask), true);
    assert.deepEqual({ ...(await pick()) }, choiceOfFallback(CLAUDE));
    // A later run began since the page showed the end.
    await ran(workspace, application, CLAUDE);
    assert.equal(await goOnWith(services, ask), false);
  }));

void test("a new application goes to the fallback agent the page named whole, and to no other", () =>
  inWorkspace(async (workspace) => {
    const sent: unknown[] = [];
    const send = async (_sent: string, _search: number | null, chosen?: unknown) => {
      sent.push(chosen);
      return { kind: "started" as const, application: 4 };
    };
    const job = { sent: "https://orchard-lane.example/jobs/1", search: null };
    const start = (settings: Settings, to: Agent) =>
      startShown(
        { ...servicesOf(workspace, settings), runs: { send } },
        {
          ...job,
          to: { fallback: to },
        },
      );
    assert.equal((await start({ ...CODEX, fallback: GROK }, CLAUDE)).kind, "agentChanged");
    assert.equal((await start(CODEX, CLAUDE)).kind, "agentChanged");
    assert.equal(
      (await start(WITH_CLAUDE, { ...CLAUDE, model: "claude/other" })).kind,
      "agentChanged",
    );
    assert.deepEqual(sent, []);
    assert.equal((await start(WITH_CLAUDE, CLAUDE)).kind, "started");
    assert.deepEqual(sent, [choiceOfFallback(CLAUDE)]);
  }));

const naming = (settings: Settings) => ({ settings: () => settings });

void test("a job saved from the browser's bar is refused once the fallback agent has changed", () => {
  assert.equal(chosenFallback(naming(CODEX), null), undefined);
  assert.deepEqual(
    chosenFallback(naming(WITH_CLAUDE), { fallback: CLAUDE }),
    choiceOfFallback(CLAUDE),
  );
  assert.throws(() => chosenFallback(naming(CODEX), { fallback: CLAUDE }));
});
