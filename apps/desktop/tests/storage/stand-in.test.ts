// When the fallback agent of Settings stands in for one at its usage limit, and that it gets an
// application only by the person's press. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { agentChoiceOf } from "@applycalm/core/agent-choices";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { changeSearchAgent } from "@applycalm/core/search-agents";
import { addSearch } from "@applycalm/core/searches";
import type { LimitWindow } from "@applycalm/harness-bridge/usage-limits";
import { heardLimits } from "../../src/main/heard-limits.ts";
import { startShown } from "../../src/main/job-start.ts";
import { fallbackShown } from "../../src/main/job-view.ts";
import { type PickServices, withOffers } from "../../src/main/job-agent.ts";
import { agentUsed, choiceOfShown, runAgent } from "../../src/main/run-agent.ts";
import {
  chosenFallback,
  goOnWith,
  fallbackShares,
  type StandIns,
  standInOf,
} from "../../src/main/stand-in.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Agent } from "../../src/shared/job.ts";
import type { StandIn } from "../../src/shared/limits.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { toolsOf } from "../main/tools-of.ts";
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
  const as = runAgent("", CODEX, choiceOfShown(agent));
  await workspace(addRunEvent(run, agentUsed(as)));
  if (resetsAt === undefined) await workspace(endRun(run, "ended"));
  else await workspace(endRun(run, "failed", { kind: "ended", reason: "usageLimit", resetsAt }));
  return run;
}

const data = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-stand-in-")));
after(() => rmSync(data, { recursive: true, force: true }));
const codexHome = join(data, "codex");
mkdirSync(codexHome);

/** What the agent menu lists: Claude Code's Opus, and Pi while the person has it in the menu. */
const LISTS = {
  piLevels: () => new Map([["openai/sample", ["low"]]]),
  cliListed: (model: string) => model === "claude/opus",
  cliLevels: () => ["low", "high"],
  directModels: new Map(),
} satisfies Partial<PickServices>;

const servicesOf = (
  workspace: Workspace,
  settings: Settings,
  more: Partial<StandIns> = {},
): StandIns & ReturnType<typeof withOffers> =>
  withOffers({
    ...LISTS,
    workspace,
    settings: () => settings,
    agentOf: (pick) => runAgent("", settings, pick),
    heard: () => [],
    providers: {
      data,
      searchRoots: { pathDirs: [], home: data, appDirs: [], platform: "darwin" },
      tools: toolsOf({ CODEX_HOME: codexHome }, () => settings),
    },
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

/** What an account told of a full limit, `ago` hours before now. */
const full = (provider: "codex" | "claude", resetsAt: string, ago = 0, more: object = {}) =>
  [
    {
      provider,
      account: null,
      windows: [{ minutes: 300, usedPercent: 100, resetsAt, heardAt: inHours(-ago), ...more }],
    },
  ] as const;

const heardOf =
  (provider: "codex" | "claude", ago = 0) =>
  () =>
    full(provider, inHours(2), ago);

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
        return standInOf(servicesOf(workspace, settings, more), null);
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
        return standInOf(servicesOf(workspace, settings, more), null);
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
        null,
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
      standInOf(servicesOf(workspace, CLAUDE_FIRST, { heard: claudeTold([[ago, PAID]]) }), null);
    assert.equal(await stands(-1), null);
    // It was told before the run met the limit, so what was paid for is used up too.
    assert.notEqual(await stands(1), null);
  }));

void test("paid usage told of with one limit ends what was told of another before it", () =>
  inWorkspace(async (workspace) => {
    const stands = (...told: Parameters<typeof claudeTold>[0]) =>
      standInOf(servicesOf(workspace, CLAUDE_FIRST, { heard: claudeTold(told) }), null);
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
      return standInOf(servicesOf(workspace, settings, { heard: () => [own, side] }), null);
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
        null,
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
    assert.equal(await standInOf(servicesOf(workspace, settings), null), null);
    const services = servicesOf(workspace, { ...WITH_CLAUDE, codexAccounts: [SAME] });
    const asWork: StandIns = {
      ...services,
      agentOf: (pick) => runAgent("", services.settings(), pick ?? choiceOfShown(fallback)),
    };
    assert.equal((await standInOf(asWork, null))?.agent.account, WORK.id);
    // Settings says so by the same rule, though the two accounts have other names.
    assert.equal(await fallbackShares(servicesOf(workspace, settings)), true);
    const apart = servicesOf(workspace, { ...settings, codexAccounts: [WORK] });
    assert.equal(await fallbackShares(apart), false);
    assert.equal(await fallbackShares(servicesOf(workspace, CODEX)), false);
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
    await workspace(changeSearchAgent(search, {}, () => choiceOfShown(GROK)));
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

const instead = { ...OWN, accountName: null };

void test("a new application goes to the fallback agent the page named whole, and to no other", () =>
  inWorkspace(async (workspace) => {
    const sent: unknown[] = [];
    const send = async (_sent: string, _search: number | null, chosen?: unknown) => {
      sent.push(chosen);
      return { kind: "started" as const, application: 4 };
    };
    const job = { sent: "https://orchard-lane.example/jobs/1", search: null };
    const start = async (settings: Settings, to: Agent, search: string | null = null) => {
      const services = { ...servicesOf(workspace, settings), runs: { send } };
      return (await startShown(services, { ...job, search, to: { fallback: to, instead } })).kind;
    };
    assert.equal(await start({ ...CODEX, fallback: GROK }, CLAUDE), "agentChanged");
    assert.equal(await start(CODEX, CLAUDE), "agentChanged");
    assert.equal(await start(WITH_CLAUDE, { ...CLAUDE, model: "claude/other" }), "agentChanged");
    // The one it stands in for is no longer the one that would start the application.
    assert.equal(await start({ ...WITH_CLAUDE, codexAccount: WORK.id }, CLAUDE), "agentChanged");
    const search = await workspace(addSearch("Backend roles, remote"));
    await workspace(changeSearchAgent(search, {}, () => choiceOfShown(GROK)));
    assert.equal(await start(WITH_CLAUDE, CLAUDE, String(search)), "agentChanged");
    assert.deepEqual(sent, []);
    assert.equal(await start({ ...WITH_CLAUDE, codexModel: "gpt-made-up" }, CLAUDE), "started");
    assert.deepEqual(sent, [choiceOfShown(CLAUDE)]);
  }));

void test("a job saved from the browser's bar is refused once either agent has changed", () =>
  inWorkspace(async (workspace) => {
    const to = { fallback: CLAUDE, instead };
    const chosen = (settings: Settings, named: { to?: typeof to } = { to }) =>
      chosenFallback(servicesOf(workspace, settings), { search: null, ...named });
    assert.equal(await chosen(CODEX, {}), undefined);
    assert.deepEqual(await chosen(WITH_CLAUDE), choiceOfShown(CLAUDE));
    await assert.rejects(chosen(CODEX));
    await assert.rejects(chosen({ ...WITH_CLAUDE, codexAccount: WORK.id }));
  }));

void test("a fallback agent whose account is removed while its search is read is refused", () =>
  inWorkspace(async (workspace) => {
    const work: Agent = { ...OWN, account: WORK.id };
    let settings: Settings = { ...CODEX, cliModel: "claude/opus", fallback: work };
    const removing: Workspace = async (effect) => {
      const done = await workspace(effect);
      settings = { language: "en", appearance: "light", cliModel: "claude/opus" };
      return done;
    };
    const search = String(await workspace(addSearch("Backend roles, remote")));
    const services = {
      workspace: removing,
      settings: () => settings,
      agentOf: (pick: Parameters<StandIns["agentOf"]>[0]) => runAgent("", settings, pick),
      offers: () => assert.fail("no pick of a page is checked"),
    };
    const to = { fallback: work, instead: { ...CLAUDE, effort: null, accountName: null } };
    await assert.rejects(chosenFallback(services, { search, to }));
  }));

void test("nothing stands in for a search whose account was removed as the person pressed Send", () =>
  inWorkspace(async (workspace) => {
    const work: Agent = { ...OWN, account: WORK.id };
    const search = await workspace(addSearch("Backend roles, remote"));
    await workspace(changeSearchAgent(search, {}, () => choiceOfShown(work)));
    const to = { fallback: CLAUDE, instead: { ...work, accountName: WORK.name } };
    const shown = { search: String(search), to };
    const chosen = (settings: Settings) => chosenFallback(servicesOf(workspace, settings), shown);
    assert.deepEqual(await chosen(WITH_CLAUDE), choiceOfShown(CLAUDE));
    const removed = { ...WITH_CLAUDE, codexAccounts: [] };
    await assert.rejects(chosen(removed), /has changed/);
    const runs = { send: () => assert.fail("no application starts") };
    const services = { ...servicesOf(workspace, removed), runs };
    const sent = "https://orchard-lane.example/jobs/1";
    assert.deepEqual(await startShown(services, { ...shown, sent }), { kind: "agentChanged" });
  }));

void test("the agent picked on a new application's page starts it, in place of its search's own", () =>
  inWorkspace(async (workspace) => {
    const sent: unknown[] = [];
    const send = async (_sent: string, _search: number | null, chosen?: unknown) => {
      sent.push(chosen);
      return { kind: "started" as const, application: 4 };
    };
    const search = String(await workspace(addSearch("Backend roles, remote")));
    await workspace(changeSearchAgent(Number(search), {}, () => choiceOfShown(GROK)));
    const work: Agent = { ...OWN, account: WORK.id };
    const start = async (settings: Settings, picked: Agent) => {
      const services = { ...servicesOf(workspace, settings), runs: { send } };
      const job = { sent: "https://orchard-lane.example/jobs/1", search, to: { picked } };
      return (await startShown(services, job)).kind;
    };
    for (const made of [CLAUDE, work]) assert.equal(await start(CODEX, made), "started");
    // A page can name what no menu offers: a model, a level, or Pi while it is off the menu.
    const pi: Agent = { ...OWN, pi: true, model: "openai/sample" };
    for (const made of [{ ...CLAUDE, model: "claude/made-up" }, { ...CLAUDE, effort: "max" }, pi])
      assert.equal(await start(CODEX, made), "agentChanged");
    // The person removed the account since, so nobody named who gets the details instead.
    const removed = { ...CODEX, codexAccounts: [] };
    assert.equal(await start(removed, work), "agentChanged");
    assert.deepEqual(sent, [CLAUDE, work].map(choiceOfShown));
    const saved = (settings: Settings) =>
      chosenFallback(servicesOf(workspace, settings), { search, to: { picked: work } });
    assert.deepEqual(await saved(CODEX), choiceOfShown(work));
    await assert.rejects(saved(removed), /has changed/);
  }));
