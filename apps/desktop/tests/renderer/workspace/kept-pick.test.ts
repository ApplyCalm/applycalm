// A pick that Settings follow: quick ones build on each other, and one that fails is no failed save
// of Settings. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { pickNewAgent, standing } from "../../../src/renderer/workspace/kept-pick.ts";
import { defaultAgent } from "../../../src/shared/fallback.ts";
import type { Agent } from "../../../src/shared/job.ts";
import type { NewAgentPick } from "../../../src/shared/new-agent.ts";
import type { Settings } from "../../../src/shared/settings.ts";

const OWN: Agent = { account: null, model: null, effort: null, serviceTier: null };
const FIRST: Settings = { language: "en", appearance: "light" };

/** The page's settings, whose saves wait for each other, and a main process that keeps one pick. */
function page() {
  let settings = FIRST;
  let last: Promise<unknown> = Promise.resolve();
  const seen: Agent[] = [];
  let failedSaves = 0;
  return {
    seen,
    failedSaves: () => failedSaves,
    state: {
      saveWith: (save: (latest: Settings) => Promise<Settings | undefined>) => {
        const kept = last.then(async () => {
          try {
            settings = (await save(settings)) ?? settings;
            return true;
          } catch {
            failedSaves += 1;
            return false;
          }
        });
        last = kept;
        return kept;
      },
    },
    calls: {
      getSettings: async () => ({ settings }),
      pickNewAgent: async ({ shown, ...change }: NewAgentPick) => {
        if (change.model === "gone") throw new Error("Unknown model.");
        seen.push(shown);
        const next = { ...shown, ...change };
        settings = { ...settings, codexModel: next.model ?? "", codexEffort: next.effort ?? "" };
        return next;
      },
    },
  };
}

void test("a second quick pick builds on the first", async () => {
  const { state, calls, seen } = page();
  const pick = (change: Partial<Agent>) => pickNewAgent(state, defaultAgent, change, calls);
  const [, second] = await Promise.all([pick({ model: "gpt-other" }), pick({ effort: "high" })]);
  assert.deepEqual(seen, [OWN, { ...OWN, model: "gpt-other" }]);
  assert.deepEqual(second, { ...OWN, model: "gpt-other", effort: "high" });
});

void test("a refused pick fails in its menu alone, and the next one goes on", async () => {
  const { state, calls, failedSaves } = page();
  const pick = (change: Partial<Agent>) => pickNewAgent(state, defaultAgent, change, calls);
  await assert.rejects(pick({ model: "gone" }), /Unknown model/);
  assert.equal(failedSaves(), 0);
  assert.deepEqual(await pick({ model: "gpt-other" }), { ...OWN, model: "gpt-other" });
});

void test("a pick on the page lasts until the agent under it changes, or its account goes", () => {
  const id = "codex-1d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07";
  const settings: Settings = { ...FIRST, codexAccounts: [{ id, name: "Work" }] };
  const agent = { ...OWN, account: id };
  const last = { search: "3", agent, over: OWN };
  assert.equal(standing(last, "3", settings, OWN), agent);
  assert.equal(standing(last, null, settings, OWN), undefined);
  assert.equal(standing(last, "3", FIRST, OWN), undefined);
  // The usual agent, or the search's own from the sidebar, is another by now.
  assert.equal(standing(last, "3", settings, { ...OWN, model: "gpt-other" }), undefined);
});
