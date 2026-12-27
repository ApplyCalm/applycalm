// When the fallback agent of Settings stands in for one at its usage limit, and that it gets an
// application only by the person's press. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { agentChoiceOf } from "@applycalm/core/agent-choices";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { changeSearchAgent } from "@applycalm/core/search-agents";
import { addSearch } from "@applycalm/core/searches";
import type { LimitWindow } from "@applycalm/harness-bridge/usage-limits";
import { heardLimits } from "../../src/main/heard-limits.ts";
import { fallbackShown } from "../../src/main/job-view.ts";
import { agentUsed, choiceOfShown, runAgent } from "../../src/main/run-agent.ts";
import { goOnWith, fallbackShares, type StandIns, standInOf } from "../../src/main/stand-in.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Agent } from "../../src/shared/job.ts";
import type { StandIn } from "../../src/shared/limits.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";
import {
  CLAUDE,
  CODEX,
  codexHome,
  full,
  GROK,
  heardOf,
  inHours,
  NAMED,
  NO_SEARCH,
  OWN,
  ran,
  servicesOf,
  WITH_CLAUDE,
  WORK,
} from "./stand-in-setup.ts";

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
    assert.equal(await standInOf(services, NO_SEARCH), null);
    assert.deepEqual(await fallbackShown(services, await workspace(storedJob(application))), {});
  }));

void test("the fallback agent stands in until the reset of the limit a run met", () =>
  limited(async ({ workspace, application, reset }) => {
    const services = servicesOf(workspace, WITH_CLAUDE);
    assert.deepEqual(await standInOf(services, NO_SEARCH), {
      agent: { ...OWN, accountName: null },
      fallback: NAMED,
      resetsAt: reset,
    });
    // A run that did its work since shows that the account has some of its limit left.
    await ran(workspace, application, OWN);
    assert.equal(await standInOf(services, NO_SEARCH), null);
    await ran(workspace, application, OWN, inHours(-1));
    assert.equal(await standInOf(services, NO_SEARCH), null);
  }));

const CLAUDE_FIRST: Settings = { ...CODEX, cliModel: "claude/opus", fallback: GROK };
const OF_EACH = [
  ["codex", { ...CODEX, fallback: GROK }],
  ["claude", CLAUDE_FIRST],
] as const;

void test("a new sign-in ends what is known of the limit, from a run or as the agent worked", () =>
  limited(async ({ workspace, application }) => {
    await ran(workspace, application, CLAUDE, inHours(1));
    for (const [provider, settings] of OF_EACH) {
      const stands = (signedIn: boolean) => {
        const more = { signedInSince: async () => signedIn, heard: heardOf(provider) };
        return standInOf(servicesOf(workspace, settings, more), NO_SEARCH);
      };
      assert.notEqual(await stands(false), null, provider);
      assert.equal(await stands(true), null, provider);
    }
  }));

const anHourAgo: StandIns["signedInSince"] = async (_agent, at) => at < inHours(-1);

void test("what an agent told of its limit after the sign-in is of the new account", () =>
  inWorkspace(async (workspace) => {
    for (const [provider, settings] of OF_EACH) {
      const told = (ago: number): Promise<StandIn | null> => {
        const more = { signedInSince: anHourAgo, heard: heardOf(provider, ago) };
        return standInOf(servicesOf(workspace, settings, more), NO_SEARCH);
      };
      assert.equal(await told(2), null, provider);
      assert.notEqual(await told(0), null, provider);
    }
  }));

void test("a limit the agent told of as it worked counts, and one with some left does not", () =>
  inWorkspace(async (workspace) => {
    const resetsAt = inHours(2);
    const told = (more: object) =>
      standInOf(
        servicesOf(workspace, WITH_CLAUDE, { heard: () => full("codex", resetsAt, 0, more) }),
        NO_SEARCH,
      );
    assert.equal((await told({}))?.resetsAt, resetsAt);
    assert.equal(await told({ usedPercent: 99.6 }), null);
    // The person pays for usage on top, which goes on past the limit.
    assert.equal(await told({ goesOn: true }), null);
  }));

const WEEK: LimitWindow = { minutes: 10_080, usedPercent: 100, resetsAt: inHours(48) };
/** The five hours, which reset before the week does, and before the test asks. */
const PAID: LimitWindow = {
  minutes: 300,
  usedPercent: 40,
  resetsAt: inHours(-0.5),
  goesOn: true,
};

/** What the app knows once Claude Code told of each limit, so many hours ago. */
const claudeTold = (told: readonly (readonly [ago: number, window: LimitWindow])[]) => {
  let clock = Date.now();
  const limits = heardLimits(() => clock);
  for (const [ago, window] of told) {
    clock = new Date(inHours(-ago)).getTime();
    limits.hears({ provider: "claude", home: undefined }, [window]);
  }
  clock = Date.now();
  return () => limits.listed("/made-up/data", CLAUDE_FIRST);
};

void test("paid usage told of after a run met the limit ends it, though the next search found nothing", () =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await setup(workspace, folder, () => assert.fail("no turn runs here"));
    await ran(workspace, application, CLAUDE, inHours(2));
    const later = await workspace(startRun(application, "codex"));
    const as = runAgent("", CODEX, choiceOfShown(CLAUDE));
    await workspace(addRunEvent(later, agentUsed(as)));
    await workspace(endRun(later, "failed", { kind: "ended", reason: "noResults" }));
    const stands = (ago: number) =>
      standInOf(
        servicesOf(workspace, CLAUDE_FIRST, { heard: claudeTold([[ago, PAID]]) }),
        NO_SEARCH,
      );
    assert.equal(await stands(-1), null);
    // It was told before the run met the limit, so what was paid for is used up too.
    assert.notEqual(await stands(1), null);
  }));

void test("paid usage told of with one limit ends what was told of another before it", () =>
  inWorkspace(async (workspace) => {
    const stands = (...told: Parameters<typeof claudeTold>[0]) =>
      standInOf(servicesOf(workspace, CLAUDE_FIRST, { heard: claudeTold(told) }), NO_SEARCH);
    // The five hours have reset since, which gives the week none of it back.
    assert.equal(await stands([2, WEEK], [1, PAID]), null);
    // Both can come in the same moment, and then the later one counts.
    assert.equal(await stands([1, WEEK], [1, PAID]), null);
    assert.notEqual(await stands([1, PAID], [1, WEEK]), null);
    // The week's limit was told of after it, so what was paid for is used up too.
    assert.notEqual(await stands([2, PAID], [1, WEEK]), null);
    // So it is once the five hours stop too.
    const { goesOn: _paid, ...stops } = { ...PAID, usedPercent: 100 };
    assert.notEqual(await stands([3, WEEK], [2, PAID], [1, stops]), null);
  }));

void test("paid usage told of by one account ends the limit another in its folder told of", () =>
  inWorkspace(async (workspace) => {
    const id = "claude-0d8f2a6e-5b1c-4f7a-9e3d-000000000001";
    const settings: Settings = { ...CLAUDE_FIRST, setups: [{ id, name: "Side" }] };
    const stands = (paidAgo: number) => {
      const [own] = full("claude", inHours(2), 2);
      const side = { ...own, account: id, windows: [], paidAt: inHours(-paidAgo) };
      return standInOf(servicesOf(workspace, settings, { heard: () => [own, side] }), NO_SEARCH);
    };
    assert.equal(await stands(1), null);
    assert.notEqual(await stands(3), null);
  }));

void test("a run that began after the agent told of its limit and did its work shows some is left", () =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await setup(workspace, folder, () => assert.fail("no turn runs here"));
    const at = (ago: number) =>
      standInOf(
        servicesOf(workspace, WITH_CLAUDE, { heard: () => full("codex", inHours(2), ago) }),
        NO_SEARCH,
      );
    await ran(workspace, application, OWN);
    assert.equal(await at(1), null);
    // A run that was already at work then used the last of it.
    assert.notEqual(await at(-1), null);
  }));

void test("a Codex account in the person's own Codex folder is at the same limit", () =>
  limited(async ({ workspace }) => {
    const SAME = { ...WORK, home: codexHome };
    const fallback = { ...OWN, account: WORK.id };
    const settings: Settings = { ...CODEX, codexAccounts: [SAME], fallback };
    assert.equal(await standInOf(servicesOf(workspace, settings), NO_SEARCH), null);
    const services = servicesOf(workspace, { ...WITH_CLAUDE, codexAccounts: [SAME] });
    const asWork: StandIns = {
      ...services,
      agentOf: (pick) => runAgent("", services.settings(), pick ?? choiceOfShown(fallback)),
    };
    assert.equal((await standInOf(asWork, NO_SEARCH))?.agent.account, WORK.id);
    // Settings says so by the same rule, though the two accounts have other names.
    assert.equal(await fallbackShares(servicesOf(workspace, settings)), true);
    const apart = servicesOf(workspace, { ...settings, codexAccounts: [WORK] });
    assert.equal(await fallbackShares(apart), false);
    assert.equal(await fallbackShares(servicesOf(workspace, CODEX)), false);
  }));

void test("a fallback agent at a limit of its own, on the same one or on a removed account does not stand in", () =>
  limited(async ({ workspace, application }) => {
    const stands = (fallback: Agent) =>
      standInOf(servicesOf(workspace, { ...CODEX, fallback }), NO_SEARCH);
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
    await workspace(changeSearchAgent(search, {}, () => choiceOfShown(GROK)));
    const services = servicesOf(workspace, WITH_CLAUDE);
    assert.equal(await standInOf(services, { search: String(search) }), null);
    assert.notEqual(await standInOf(services, NO_SEARCH), null);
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
    assert.deepEqual({ ...(await pick()) }, choiceOfShown(CLAUDE));
    // A later run began since the page showed the end.
    await ran(workspace, application, CLAUDE);
    assert.equal(await goOnWith(services, ask), false);
  }));

void test("a run that began before the pick was kept refuses the press", () =>
  limited(async ({ workspace, application, run }) => {
    const picked = async () => (await workspace(agentChoiceOf(application))) !== undefined;
    let beganFirst = false;
    // The reset starts a run as soon as a step of the press is over.
    const between: Workspace = async (effect) => {
      const done = await workspace(effect);
      beganFirst ||= !(await picked());
      await workspace(startRun(application, "codex"));
      return done;
    };
    const ask = { application: String(application), run, fallback: CLAUDE };
    assert.equal(await goOnWith(servicesOf(between, WITH_CLAUDE), ask), true);
    assert.equal(beganFirst, false);
  }));
