// Which provider, model and level an agent may name for its helper (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type HelperModel,
  helperTarget,
  recipientOf,
  type TargetSources,
  typedRecipient,
} from "../../src/main/helper-targets.ts";
import { harnessOf, runAgent } from "../../src/main/run-agent.ts";
import type { Settings } from "../../src/shared/settings.ts";

const SETTINGS: Settings = { language: "en", appearance: "system" };
const CODEX: readonly HelperModel[] = [
  { id: "made-up-large", efforts: ["low", "high"], own: true },
  { id: "made-up-small", efforts: ["low"] },
];
const CLAUDE: readonly HelperModel[] = [
  { id: "claude/opus", efforts: ["low", "high"] },
  { id: "claude/haiku", efforts: [] },
];

function sourcesOf(change: Partial<Settings> = {}, read?: TargetSources["models"]) {
  const settings = { ...SETTINGS, ...change };
  const asked: string[] = [];
  const sources: TargetSources = {
    settings: () => settings,
    agentOf: (picked) => runAgent("/data", settings, picked),
    cliFound: () => ["claude"],
    models: async (provider, account) => {
      asked.push(provider);
      if (read) return read(provider, account);
      return provider === "codex" ? CODEX : provider === "claude" ? CLAUDE : [];
    },
  };
  return { sources, asked, parent: sources.agentOf(undefined) };
}

const refusalOf = (outcome: Awaited<ReturnType<typeof helperTarget>>) => {
  assert.ok("refused" in outcome, "it was allowed");
  return outcome.refused;
};
const agentFrom = (outcome: Awaited<ReturnType<typeof helperTarget>>) => {
  assert.ok(!("refused" in outcome), "it was refused");
  return outcome;
};

void test("a helper that names its agent's own provider or model runs as that agent does", async () => {
  const { sources } = sourcesOf({ codexModel: "made-up-small", codexEffort: "low" });
  const parent = sources.agentOf(undefined);
  for (const asks of [{ harness: "codex" }, { model: "made-up-small" }])
    assert.equal(agentFrom(await helperTarget(sources, parent, asks)), parent);
});

void test("a helper runs on a provider of the menu, with a model and a level it offers", async () => {
  const { sources, asked, parent } = sourcesOf();
  for (const model of ["opus", "claude/opus"]) {
    const asks = { harness: "claude", model, effort: "high" };
    const agent = agentFrom(await helperTarget(sources, parent, asks));
    assert.equal(harnessOf(agent), "claude");
    assert.deepEqual([agent.cliModel, agent.effort], ["claude/opus", "high"]);
  }
  assert.deepEqual(asked, ["claude", "claude"], "only the named provider was asked");
});

void test("a refusal names what the agent may use", async () => {
  const { sources, parent } = sourcesOf();
  const refused = async (asks: Parameters<typeof helperTarget>[2]) =>
    refusalOf(await helperTarget(sources, parent, asks));
  assert.match(await refused({ harness: "grok" }), /"grok".*codex, claude/s);
  assert.match(await refused({ harness: "claude" }), /opus, haiku/);
  assert.match(await refused({ harness: "claude", model: "sonnet" }), /"sonnet".*opus, haiku/s);
  assert.match(
    await refused({ harness: "claude", model: "opus", effort: "max" }),
    /"max".*low, high/s,
  );
  assert.match(
    await refused({ harness: "claude", model: "haiku", effort: "low" }),
    /no reasoning level/,
  );
  assert.match(await refused({ model: "opus" }), /made-up-large, made-up-small/);
});

void test("a provider the person left out of the menu is refused, and so is a model they hid", async () => {
  const off = sourcesOf({ offMenu: ["claude"] });
  const asks = { harness: "claude", model: "opus" };
  assert.match(refusalOf(await helperTarget(off.sources, off.parent, asks)), /: codex\./);
  for (const harness of ["pi", "opencode"])
    refusalOf(await helperTarget(off.sources, off.parent, { harness, model: "openai/one" }));
  assert.deepEqual(off.asked, []);

  const menuModels = [{ source: "claude" as const, hidden: ["claude/opus"], order: [] }];
  const hid = sourcesOf({ menuModels });
  const refused = refusalOf(await helperTarget(hid.sources, hid.parent, asks));
  assert.match(refused, /Use one of: haiku\./);
});

void test("a helper runs on a model the person typed, which is in the menu whatever they hid", async () => {
  const models = [{ id: "claude/made-up", name: "Mine" }, { id: "claude/opus" }];
  const menuModels = [{ source: "claude" as const, hidden: ["claude/made-up"], order: [] }];
  const { sources, parent } = sourcesOf({ tools: { claude: { models } }, menuModels });
  const asks = { harness: "claude", model: "made-up" };
  const agent = agentFrom(await helperTarget(sources, parent, asks));
  assert.deepEqual([agent.cliModel, agent.effort], ["claude/made-up", null]);
  const leveled = refusalOf(await helperTarget(sources, parent, { ...asks, effort: "high" }));
  assert.match(leveled, /no reasoning level/);
  const others = refusalOf(await helperTarget(sources, parent, { ...asks, model: "sonnet" }));
  assert.match(others, /Use one of: opus, haiku, made-up\./);
});

void test("another model of the agent's own Codex keeps its account and takes no level with it", async () => {
  const id = "codex-00000000-0000-4000-8000-000000000001";
  const change = { codexAccounts: [{ id, name: "Work" }], codexAccount: id, codexEffort: "high" };
  const { sources, parent } = sourcesOf(change);
  const agent = agentFrom(await helperTarget(sources, parent, { model: "made-up-small" }));
  assert.deepEqual([agent.account, agent.model, agent.effort], [id, "made-up-small", null]);
  // With no model named, the levels are those of the model Codex runs by itself.
  const low = agentFrom(await helperTarget(sources, parent, { effort: "low" }));
  assert.deepEqual([low.model, low.effort], [null, "low"]);
});

void test("a model the person typed is no way into a provider that lists none", async () => {
  const tools = { opencode: { models: [{ id: "openai/made-up" }] } };
  const { sources, parent } = sourcesOf({ directInPicker: true, tools });
  const asks = { harness: "opencode", model: "openai/made-up" } as const;
  assert.match(refusalOf(await helperTarget(sources, parent, asks)), /offers you no model/);
});

void test("a list the app cannot read refuses the provider, and says to go on without it", async () => {
  const { sources, parent } = sourcesOf({}, () => Promise.reject(new Error("Signed out")));
  const asks = { harness: "claude", model: "opus" };
  assert.match(refusalOf(await helperTarget(sources, parent, asks)), /not ready.*leave it out/is);
});

void test("what is typed for a provider's tool can name another address, so it is another recipient", () => {
  const agent = sourcesOf({ cliModel: "claude/opus" }).parent;
  assert.deepEqual(typedRecipient(agent, ""), { to: "claude" });
  assert.deepEqual(typedRecipient(agent, "made-up-mark"), { to: "claude@made-up-mark" });
});

void test("a recipient is a provider's account, and through Pi or OpenCode the model's maker", () => {
  const { sources } = sourcesOf();
  const base = { account: null, model: null, effort: null, serviceTier: null };
  const of = (pick: object) => recipientOf(sources.agentOf({ ...base, ...pick }));
  assert.equal(of({}), "codex:own");
  assert.equal(of({ model: "made-up-small" }), "codex:own");
  assert.equal(of({ cliModel: "claude/opus" }), "claude");
  assert.equal(of({ piModel: "anthropic/one" }), "pi:anthropic");
  assert.equal(of({ openCodeModel: "mistral/one" }), "opencode:mistral");
});
