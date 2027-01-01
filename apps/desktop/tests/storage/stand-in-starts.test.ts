// A page can start an application with the fallback agent or with one picked there, and the start
// checks both anew. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { changeSearchAgent } from "@applycalm/core/search-agents";
import { addSearch } from "@applycalm/core/searches";
import { startShown } from "../../src/main/job-start.ts";
import { choiceOfShown, runAgent } from "../../src/main/run-agent.ts";
import { chosenFallback, type StandIns, standInOf } from "../../src/main/stand-in.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Agent } from "../../src/shared/job.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { inWorkspace } from "./job-run-setup.ts";
import {
  CLAUDE,
  CODEX,
  full,
  GROK,
  heardOf,
  inHours,
  NAMED,
  OWN,
  servicesOf,
  WITH_CLAUDE,
  WORK,
} from "./stand-in-setup.ts";

/** Codex as told that its limit is full, on its own sign-in and on the account Work. */
const CODEX_FULL: Partial<StandIns> = {
  heard: () =>
    [null, WORK.id].flatMap((account) =>
      full("codex", inHours(2)).map((one) => ({ ...one, account })),
    ),
};

const startsNone = () => assert.fail("no application starts");
const instead = { ...OWN, accountName: null };

void test("a new application goes to the fallback agent the page named whole, and to no other", () =>
  inWorkspace(async (workspace) => {
    const sent: unknown[] = [];
    const send = async (_sent: string, _search: number | null, chosen?: unknown) => {
      sent.push(chosen);
      return { kind: "started" as const, application: 4 };
    };
    const job = { sent: "https://orchard-lane.example/jobs/1", search: null };
    const limit = { heard: heardOf("codex") };
    const start = async (settings: Settings, to: Agent, search: string | null = null) => {
      const services = {
        ...servicesOf(workspace, settings, limit),
        runs: { send, start: startsNone },
        actionFailed: assert.ifError,
      };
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
    // The limit is read anew: Codex goes on by now, whatever the page still says.
    const services = {
      ...servicesOf(workspace, WITH_CLAUDE),
      runs: { send, start: startsNone },
      actionFailed: assert.ifError,
    };
    const to = { fallback: CLAUDE, instead };
    assert.deepEqual(await startShown(services, { ...job, to }), { kind: "agentChanged" });
    assert.equal(sent.length, 1);
  }));

void test("the fallback agent stands in for the one picked on the page at its limit", () =>
  inWorkspace(async (workspace) => {
    const search = String(await workspace(addSearch("Backend roles, remote")));
    await workspace(changeSearchAgent(Number(search), {}, () => choiceOfShown(OWN)));
    const settings: Settings = { ...CODEX, fallback: GROK };
    const at = servicesOf(workspace, settings, { heard: heardOf("claude") });
    assert.equal(await standInOf(at, { search }), null);
    const shown = await standInOf(at, { search, picked: CLAUDE });
    assert.deepEqual(shown?.agent, NAMED);
    assert.equal(shown?.fallback.cli, "grok");
    const to = { fallback: GROK, instead: NAMED, picked: CLAUDE };
    assert.deepEqual(await chosenFallback(at, { search, to }), choiceOfShown(GROK));
    // Without the pick the search's own agent would start it, which has no limit.
    const { picked: _picked, ...unpicked } = to;
    await assert.rejects(chosenFallback(at, { search, to: unpicked }), /has changed/);
    const free = servicesOf(workspace, settings);
    await assert.rejects(chosenFallback(free, { search, to }), /has changed/);
    // A page can name any pick, so one no menu offers gets nothing started.
    const odd = { ...to, picked: { ...CLAUDE, model: "claude/made-up" } };
    await assert.rejects(chosenFallback(at, { search, to: odd }), /has changed/);
  }));

void test("a job saved from the browser's bar is refused once either agent has changed", () =>
  inWorkspace(async (workspace) => {
    const to = { fallback: CLAUDE, instead };
    const chosen = (settings: Settings, named: { to?: typeof to } = { to }) =>
      chosenFallback(servicesOf(workspace, settings, CODEX_FULL), { search: null, ...named });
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
      settings = { ...settings, codexAccounts: [] };
      return done;
    };
    const search = String(await workspace(addSearch("Backend roles, remote")));
    const services = (read: Workspace) =>
      servicesOf(read, settings, {
        settings: () => settings,
        agentOf: (pick) => runAgent("", settings, pick),
        heard: heardOf("claude"),
      });
    const to = { fallback: work, instead: { ...CLAUDE, effort: null, accountName: null } };
    assert.deepEqual(await chosenFallback(services(workspace), { search, to }), work);
    await assert.rejects(chosenFallback(services(removing), { search, to }), /has changed/);
  }));

void test("nothing stands in for a search whose account was removed as the person pressed Send", () =>
  inWorkspace(async (workspace) => {
    const work: Agent = { ...OWN, account: WORK.id };
    const search = await workspace(addSearch("Backend roles, remote"));
    await workspace(changeSearchAgent(search, {}, () => choiceOfShown(work)));
    const to = { fallback: CLAUDE, instead: { ...work, accountName: WORK.name } };
    const shown = { search: String(search), to };
    const chosen = (settings: Settings) =>
      chosenFallback(servicesOf(workspace, settings, CODEX_FULL), shown);
    assert.deepEqual(await chosen(WITH_CLAUDE), choiceOfShown(CLAUDE));
    const removed = { ...WITH_CLAUDE, codexAccounts: [] };
    await assert.rejects(chosen(removed), /has changed/);
    const runs = { send: startsNone, start: startsNone };
    const shows = servicesOf(workspace, removed, CODEX_FULL);
    const services = { ...shows, runs, actionFailed: assert.ifError };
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
      const services = {
        ...servicesOf(workspace, settings),
        runs: { send, start: startsNone },
        actionFailed: assert.ifError,
      };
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
