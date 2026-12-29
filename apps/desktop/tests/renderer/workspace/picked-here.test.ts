// How long an agent picked on the page of a new application stands. Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  picks,
  pickSavedOn,
  pickSent,
  standing,
} from "../../../src/renderer/workspace/picked-here.ts";
import type { Agent } from "../../../src/shared/job.ts";
import type { Settings } from "../../../src/shared/settings.ts";

const OWN: Agent = { account: null, model: null, effort: null, serviceTier: null };
const OTHER: Agent = { ...OWN, model: "gpt-other" };
const FIRST: Settings = { language: "en", appearance: "light" };

void test("a pick on the page lasts until the agent under it changes, or its account goes", () => {
  const id = "codex-1d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07";
  const settings: Settings = { ...FIRST, codexAccounts: [{ id, name: "Work" }] };
  const agent = { ...OWN, account: id };
  const last = { agent, over: OWN };
  assert.equal(standing(last, settings, OWN), agent);
  assert.equal(standing(undefined, settings, OWN), undefined);
  assert.equal(standing(last, FIRST, OWN), undefined);
  // The usual agent, or the search's own from the sidebar, is another by now.
  assert.equal(standing(last, settings, { ...OWN, model: "gpt-other" }), undefined);
});

const picked = () => picks.get("new:3")?.agent.model;

void test("a start lets go of the pick it went out with, and of none made meanwhile", () => {
  const pick = (agent: Agent) => picks.change("new:3", () => ({ agent, over: OWN }));
  pick(OTHER);
  const first = pickSent("3");
  first();
  assert.equal(picked(), undefined);
  pick(OTHER);
  const second = pickSent("3");
  pick({ ...OWN, model: "gpt-new" });
  second();
  assert.equal(picked(), "gpt-new");
  const none = pickSent("4");
  none();
  assert.equal(picks.get("new:4"), undefined);
});

void test("a Save on an application's page leaves the pick for the next application", () => {
  picks.change("new:3", () => ({ agent: OTHER, over: OWN }));
  pickSavedOn("#workspace/12", "3")();
  assert.equal(picked(), "gpt-other");
  pickSavedOn("#workspace/new/3", "3")();
  assert.equal(picked(), undefined);
});
