// The agent a job search's new applications start with (T3_FEATURES §8). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Result } from "effect";
import { addedWith, type AgentChoice, agentChoiceOf, chooseAgent } from "../src/agent-choices.ts";
import { addApplication } from "../src/applications.ts";
import { changeSearchAgent, followSettings, searchAgents } from "../src/search-agents.ts";
import { addedTo, addSearch, removeSearch, SearchNotFound } from "../src/searches.ts";
import { storageLayer } from "../src/storage.ts";
import { KESTREL as job } from "./filling.ts";
import { inFolder, run } from "./folder.ts";

const WORK = { account: "codex-work", model: "gpt-made-up", effort: "high", serviceTier: "fast" };
/** The agent a search with no pick follows, as Settings names it. */
const settings = (stored: AgentChoice | undefined): AgentChoice => stored ?? WORK;
const PI = { account: null, model: null, effort: "high", serviceTier: null, piModel: "openai/x" };

void test("an application made in a search starts with the search's agent, and keeps it", () =>
  inFolder(async (folder) => {
    const layer = storageLayer(folder);
    const search = await run(layer, addSearch("Backend roles, remote"));
    const earlier = await run(layer, addedTo(search, addApplication(job)));
    await run(layer, changeSearchAgent(search, PI, settings));
    assert.deepEqual(await run(layer, searchAgents), new Map([[search, PI]]));
    const made = await run(layer, addedTo(search, addApplication(job)));
    const outside = await run(layer, addedTo(null, addApplication(job)));
    await run(layer, changeSearchAgent(search, { effort: "low" }, settings));
    const picks = [earlier, made, outside].map((id) => run(layer, agentChoiceOf(id)));
    assert.deepEqual(await Promise.all(picks), [undefined, PI, undefined]);
    // The person's own pick for the application stands in place of the one it started with.
    await run(layer, chooseAgent(made, WORK));
    assert.deepEqual(await run(layer, agentChoiceOf(made)), WORK);
    assert.deepEqual(await run(layer, searchAgents), new Map([[search, { ...PI, effort: "low" }]]));
  }));

void test("a search follows Settings again, and a removed one takes its agent with it", () =>
  inFolder(async (folder) => {
    const layer = storageLayer(folder);
    const [one, other] = await run(layer, Effect.all([addSearch("Maps"), addSearch("Gardens")]));
    await run(layer, changeSearchAgent(one, WORK, settings));
    await run(layer, changeSearchAgent(other, PI, settings));
    await run(layer, followSettings(one));
    assert.deepEqual(await run(layer, searchAgents), new Map([[other, PI]]));
    const made = await run(layer, addedTo(one, addApplication(job)));
    assert.equal(await run(layer, agentChoiceOf(made)), undefined);
    await run(layer, removeSearch(other));
    assert.deepEqual(await run(layer, searchAgents), new Map());
    const ended = await run(layer, Effect.result(changeSearchAgent(other, WORK, settings)));
    assert.ok(Result.isFailure(ended) && ended.failure instanceof SearchNotFound, String(ended));
  }));

void test("the search's agent takes the place of the one a new application starts with", () =>
  inFolder(async (folder) => {
    const layer = storageLayer(folder);
    const search = await run(layer, addSearch("Backend roles, remote"));
    const start = () => run(layer, addedTo(search, addedWith(WORK, addApplication(job))));
    assert.deepEqual(await run(layer, agentChoiceOf(await start())), WORK);
    await run(layer, changeSearchAgent(search, PI, settings));
    assert.deepEqual(await run(layer, agentChoiceOf(await start())), PI);
  }));
