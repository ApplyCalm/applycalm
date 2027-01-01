import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import {
  AccountFolderChanged,
  AccountRemoved,
  CodexHomeChanged,
} from "../../src/main/codex-accounts.ts";
import { InvalidProviderFile, providerStore } from "../../src/main/codex-provider.ts";
import {
  acceptsConfirmation,
  agentUsed,
  choiceOf,
  confirmAsk,
  providerStop,
  runAgent,
  setupOf,
  stopFor,
} from "../../src/main/run-agent.ts";
import type { Settings } from "../../src/shared/settings.ts";

// Made-up data only (AGENTS.md, rule 8).
const root = mkdtempSync(join(tmpdir(), "applycalm-run-agent-"));
after(() => rmSync(root, { recursive: true, force: true }));
const data = join(root, "data");
mkdirSync(data);

const WORK = { id: "codex-11111111-1111-4111-8111-111111111111", name: "Work" };
const SIDE = {
  id: "codex-22222222-2222-4222-8222-222222222222",
  name: "Side",
  home: "/made-up/side",
};
/** Settings that run applications with Work, on a model, effort and speed of their own. */
const SETTINGS: Settings = {
  language: "en",
  appearance: "system",
  codexAccounts: [WORK, SIDE],
  codexAccount: WORK.id,
  codexModel: "gpt-settings",
  codexEffort: "medium",
  codexServiceTier: "fast",
};

/** A pick of the person's own Codex, with Codex's own model, effort and speed. */
const OWN = { account: null, model: null, effort: null, serviceTier: null };

const workHome = join(data, "codex-accounts", WORK.id, "home");
const workFile = join(data, "codex-accounts", WORK.id, "provider.json");
const ownFile = join(data, "codex-provider.json");

void test("an application with no pick runs with Settings' account, model, effort and speed", () => {
  assert.deepEqual(runAgent(data, SETTINGS, undefined), {
    account: WORK.id,
    name: "Work",
    home: workHome,
    providerFile: workFile,
    model: "gpt-settings",
    effort: "medium",
    serviceTier: "fast",
  });
  const plain: Settings = { language: "en", appearance: "system", codexModel: "  " };
  assert.deepEqual(runAgent(data, plain, undefined), {
    account: null,
    name: null,
    home: undefined,
    providerFile: ownFile,
    model: null,
    effort: null,
    serviceTier: null,
  });
});

void test("Settings that name an account no longer listed run the person's own Codex on Settings' model", () => {
  // Settings' model holds for every account, as the owner chose "once for all" on 2026-12-06.
  const dangling: Settings = { ...SETTINGS, codexAccounts: [SIDE] };
  assert.deepEqual(runAgent(data, dangling, undefined), {
    account: null,
    name: null,
    home: undefined,
    providerFile: ownFile,
    model: "gpt-settings",
    effort: "medium",
    serviceTier: "fast",
  });
});

void test("a pick runs with its own account and traits, the person's own Codex though Settings names Work", () => {
  assert.deepEqual(runAgent(data, SETTINGS, OWN), {
    account: null,
    name: null,
    home: undefined,
    providerFile: ownFile,
    model: null,
    effort: null,
    serviceTier: null,
  });
  const side = { account: SIDE.id, model: "gpt-side", effort: "high", serviceTier: null };
  assert.deepEqual(runAgent(data, SETTINGS, side), {
    account: SIDE.id,
    name: "Side",
    home: "/made-up/side",
    providerFile: join(data, "codex-accounts", SIDE.id, "provider.json"),
    model: "gpt-side",
    effort: "high",
    serviceTier: null,
  });
});

void test("a pick of an account the person removed stays that pick, and stops its turn", async () => {
  const picked = { account: "codex-gone", model: "gpt-side", effort: "low", serviceTier: null };
  const gone = runAgent(data, SETTINGS, picked);
  assert.equal(gone.removed, true);
  assert.deepEqual(choiceOf(gone), picked);
  assert.ok((await providerStop(gone, undefined)) instanceof AccountRemoved);
  // Settings names no removed account, and the person's own Codex is never one.
  assert.equal(runAgent(data, SETTINGS, undefined).removed, undefined);
  assert.equal(runAgent(data, SETTINGS, { ...picked, account: null }).removed, undefined);
});

void test("a run records the account it used by id and name, and hands Codex the account, its home and traits", () => {
  const agent = runAgent(data, SETTINGS, undefined);
  assert.deepEqual(agentUsed(agent), {
    kind: "agentUsed",
    account: WORK.id,
    accountName: "Work",
    model: "gpt-settings",
    effort: "medium",
    serviceTier: "fast",
  });
  assert.deepEqual(setupOf(agent), {
    account: WORK.id,
    home: workHome,
    model: "gpt-settings",
    effort: "medium",
    serviceTier: "fast",
  });
  // The person's own Codex names no home, so a Settings account's home cannot stand in for it.
  const own = setupOf(runAgent(data, SETTINGS, OWN));
  assert.deepEqual(own, { home: undefined });
  assert.equal("home" in own, true);
});

void test("a confirmed provider goes to the account of the run that asked, though the pick changed since", async () => {
  const asking = runAgent(data, SETTINGS, undefined);
  // Add account made the account's folder, as makeAccount does.
  mkdirSync(join(data, "codex-accounts", WORK.id), { recursive: true });
  const provider = { name: "corp", address: "https://llm.example.com/v1" };
  const since = { ...SETTINGS, codexAccount: SIDE.id };
  const sideFile = runAgent(data, since, undefined).providerFile;
  await confirmAsk({ provider, account: asking.account, file: asking.providerFile }, since);
  assert.deepEqual(await providerStore(workFile).read(), provider);
  for (const file of [ownFile, sideFile]) assert.equal(existsSync(file), false);
  await confirmAsk(undefined, SETTINGS);
  assert.equal(existsSync(ownFile), false);
});

void test("a yes to a provider whose address ApplyCalm cannot tell is kept in no file", async () => {
  mkdirSync(join(data, "codex-accounts", WORK.id), { recursive: true });
  const { account, providerFile: file } = runAgent(data, SETTINGS, undefined);
  const before = existsSync(file) ? readFileSync(file, "utf8") : undefined;
  const provider = { name: "corp", address: null, service: "Amazon Bedrock", hash: "made-up" };
  assert.deepEqual(await confirmAsk({ provider, account, file }, SETTINGS), { once: provider });
  assert.equal(existsSync(file) ? readFileSync(file, "utf8") : undefined, before);
});

void test("a provider confirmed for an account removed since its turn asked is kept nowhere", async () => {
  // Side's turn asked; then Remove took Side and its folder from Settings.
  const asking = runAgent(data, SETTINGS, { ...OWN, account: SIDE.id });
  const provider = { name: "corp", address: "https://llm.example.com/v1" };
  const removed: Settings = { ...SETTINGS, codexAccounts: [WORK] };
  await confirmAsk({ provider, account: SIDE.id, file: asking.providerFile }, removed);
  assert.equal(existsSync(asking.providerFile), false);
  assert.equal(existsSync(ownFile), false);
});

void test("a confirmation whose account folder went gives back the changed folder", async () => {
  const asking = runAgent(data, SETTINGS, { ...OWN, account: SIDE.id });
  const provider = { name: "corp", address: "https://llm.example.com/v1" };
  const ask = { provider, account: SIDE.id, file: asking.providerFile };
  // Side names a Codex home of its own, so the folder that went is ApplyCalm's.
  assert.ok((await confirmAsk(ask, SETTINGS)).unsaved instanceof AccountFolderChanged);
  assert.equal(existsSync(asking.providerFile), false);
});

void test("a changed folder of a named account names ApplyCalm's own, as its Codex home is elsewhere", () => {
  const side = runAgent(data, SETTINGS, { ...OWN, account: SIDE.id });
  const changed = new CodexHomeChanged({ home: dirname(side.providerFile) });
  assert.ok(stopFor(side, changed) instanceof AccountFolderChanged);
  const invalid = new InvalidProviderFile();
  assert.equal(stopFor(side, invalid), invalid);
  // A made account's home is inside that folder, and the person's own Codex keeps no account folder.
  const work = runAgent(data, SETTINGS, { ...OWN, account: WORK.id });
  const workChanged = new CodexHomeChanged({ home: dirname(work.providerFile) });
  assert.equal(stopFor(work, workChanged), workChanged);
  const own = runAgent(data, SETTINGS, OWN);
  const ownChanged = new CodexHomeChanged({ home: data });
  assert.equal(stopFor(own, ownChanged), ownChanged);
  assert.equal(stopFor(side, undefined), undefined);
});

void test("OpenCode runs locked with its selected model unless this application picked Codex", () => {
  const openCode = { source: "direct", model: "openai/sample" } as const;
  const current = { ...SETTINGS, openCode, ownSetup: true };
  const agent = runAgent(data, current, undefined);
  assert.deepEqual(setupOf(agent), { openCode });
  assert.equal(agentUsed(agent).model, "openai/sample");
  assert.equal(agent.home, undefined);
  assert.equal(agent.account, null);
  assert.deepEqual(runAgent(data, current, OWN), runAgent(data, SETTINGS, OWN));
});

void test("a direct OpenCode pick survives a change of the default to Codex", () => {
  const picked = { ...OWN, openCodeModel: "mistral/sample" };
  assert.deepEqual(setupOf(runAgent(data, SETTINGS, picked)), {
    openCode: { source: "direct", model: "mistral/sample" },
  });
});

void test("a queued confirmation must match before a turn can replace another application", async () => {
  const agent = runAgent(data, SETTINGS, undefined);
  assert.equal(acceptsConfirmation(agent, ownFile), false);
  assert.equal(acceptsConfirmation(agent, workFile), true);
  assert.equal(
    acceptsConfirmation(
      runAgent(
        data,
        { ...SETTINGS, openCode: { source: "direct", model: "openai/sample" } },
        undefined,
      ),
      ownFile,
    ),
    false,
  );
});

void test("a provider switch during shutdown cancels the handover before sending anything", async () => {
  const { agentAfterHandover } = await import("../../src/main/run-agent.ts");
  const work = runAgent(data, SETTINGS, undefined);
  const own = runAgent(data, SETTINGS, OWN);
  let current = work;
  let stops = 0;
  const read = async () => current;
  const handover = async () => {
    stops += 1;
    current = own;
  };
  assert.equal(await agentAfterHandover(ownFile, read, handover), undefined);
  assert.equal(stops, 0);
  assert.equal(await agentAfterHandover(workFile, read, handover), undefined);
  assert.equal(stops, 1);
  assert.deepEqual(await agentAfterHandover(ownFile, read, handover), { agent: own });
  assert.equal(stops, 2);
});

void test("a phone removed before or during the handover gets no turn", async () => {
  const { agentAfterHandover } = await import("../../src/main/run-agent.ts");
  const agent = runAgent(data, SETTINGS, undefined);
  let [there, handovers] = [true, 0];
  const allowed = () => there;
  const handover = async () => {
    handovers += 1;
    there = false;
  };
  const start = () => agentAfterHandover(undefined, async () => agent, handover, { allowed });
  assert.equal(await start(), undefined);
  assert.equal(handovers, 1);
  // Removed before it, the phone makes no turn at work give way.
  assert.equal(await start(), undefined);
  assert.equal(handovers, 1);
});

void test("a saved search cannot switch to TinyFish or a different model after Try again", async () => {
  const { agentAfterHandover } = await import("../../src/main/run-agent.ts");
  const openCode = { source: "direct", model: "openai/sample" } as const;
  const codex = runAgent(data, SETTINGS, undefined);
  const direct = runAgent(data, { ...SETTINGS, openCode }, undefined);
  const read = async () => direct;
  let stops = 0;
  const stop = async () => {
    stops += 1;
  };
  assert.equal(await agentAfterHandover({ searchModel: null }, read, stop), undefined);
  const shown = { searchModel: openCode.model };
  assert.equal(await agentAfterHandover(shown, async () => codex, stop), undefined);
  assert.equal(await agentAfterHandover({ searchModel: "mistral/other" }, read, stop), undefined);
  assert.deepEqual(await agentAfterHandover(shown, read, stop), { agent: direct });
  assert.equal(stops, 1);
});

void test("a saved search cannot switch to another account of the same model", () => {
  const id = "claude-0d8f2a6e-5b1c-4f7a-9e3d-000000000001";
  const cliModel = "claude/opus";
  const own = { ...SETTINGS, cliModel, setups: [{ id, name: "Side" }] };
  const [mine, side] = [own, { ...own, agentSetup: id }].map((one) =>
    runAgent(data, one, undefined),
  );
  if (!mine || !side) throw new Error("no agents");
  assert.equal(side.account, id);
  const asked = { searchModel: cliModel, searchAccount: null };
  assert.equal(acceptsConfirmation(mine, asked), true);
  assert.equal(acceptsConfirmation(side, asked), false);
  assert.equal(acceptsConfirmation(side, { ...asked, searchAccount: id }), true);
});

void test("a turn its provider check stops asks no turn at work to give way", async () => {
  const { agentAfterHandover } = await import("../../src/main/run-agent.ts");
  const agent = runAgent(data, SETTINGS, undefined);
  let handovers = 0;
  const handover = async () => {
    handovers += 1;
  };
  const read = async () => agent;
  const stop = new InvalidProviderFile();
  const stopped = await agentAfterHandover(undefined, read, handover, { stops: async () => stop });
  assert.deepEqual(stopped, { agent, stop });
  assert.equal(handovers, 0);
  assert.deepEqual(await agentAfterHandover(undefined, read, handover), { agent });
  assert.equal(handovers, 1);
});

void test("a start its provider check stops claims nothing, so no earlier start stops being current", async () => {
  const { agentAfterHandover } = await import("../../src/main/run-agent.ts");
  const agent = runAgent(data, SETTINGS, undefined);
  const steps: string[] = [];
  const read = async () => agent;
  const handover = async () => {
    steps.push("handover");
  };
  const claim = () => {
    steps.push("claim");
  };
  const stop = new InvalidProviderFile();
  const stopped = await agentAfterHandover(undefined, read, handover, {
    claim,
    stops: async () => stop,
  });
  assert.deepEqual(stopped, { agent, stop });
  assert.deepEqual(steps, []);
  assert.equal(
    await agentAfterHandover(undefined, read, handover, { claim, when: () => false }),
    undefined,
  );
  assert.deepEqual(steps, []);
  await agentAfterHandover(undefined, read, handover, { claim });
  assert.deepEqual(steps, ["claim", "handover"]);
});

void test("a Codex turn stops on its provider's read or save before it starts, and Pi's never", async () => {
  // A data folder of its own, where Work has confirmed no provider yet.
  const fresh = join(root, "fresh");
  const agent = runAgent(fresh, SETTINGS, undefined);
  mkdirSync(dirname(agent.providerFile), { recursive: true });
  assert.equal(await providerStop(agent, undefined), undefined);
  mkdirSync(agent.providerFile);
  try {
    assert.ok((await providerStop(agent, undefined)) instanceof InvalidProviderFile);
    const pi = runAgent(fresh, { ...SETTINGS, piModel: "openai/sample" }, undefined);
    assert.equal(
      await providerStop({ ...pi, providerFile: agent.providerFile }, undefined),
      undefined,
    );
  } finally {
    rmSync(agent.providerFile, { recursive: true });
  }
  const unsaved = new CodexHomeChanged({ home: dirname(agent.providerFile) });
  assert.equal(await providerStop(agent, unsaved), unsaved);
});

void test("Pi runs only when selected and never accepts a Codex or search confirmation", async () => {
  const piModel = "openai/sample";
  const options = { ...SETTINGS, piModel };
  const chosen = runAgent(data, options, undefined);
  assert.deepEqual(setupOf(chosen), { piModel });
  assert.equal(acceptsConfirmation(chosen, { searchModel: null }), false);
  assert.equal(acceptsConfirmation(chosen, chosen.providerFile), false);
  assert.equal(agentUsed(chosen).pi, true);
  assert.equal(runAgent(data, options, OWN).piModel, undefined);
  const saved = { ...OWN, piModel };
  assert.deepEqual(setupOf(runAgent(data, SETTINGS, saved)), { piModel });
});

void test("imports follow the Pi default while job picks can override it or use Pi's own level", () => {
  const piModel = "openai/sample";
  const options = { ...SETTINGS, piModel, piEffort: "high" } as const;
  assert.deepEqual(setupOf(runAgent(data, options, undefined)), { piModel, effort: "high" });
  const saved = { ...OWN, piModel, effort: "off" };
  const agent = runAgent(data, options, saved);
  assert.deepEqual(setupOf(agent), { piModel, effort: "off" });
  assert.equal(agentUsed(agent).effort, "off");
  assert.deepEqual(setupOf(runAgent(data, options, { ...saved, effort: null })), { piModel });
});

void test("a tool and OpenCode run at Settings' level until a pick names its own or none", () => {
  const cliModel = "claude/opus";
  const cli = { ...SETTINGS, cliModel, cliEffort: "high" } as const;
  assert.deepEqual(setupOf(runAgent(data, cli, undefined)), { cliModel, effort: "high" });
  const low = runAgent(data, cli, { ...OWN, cliModel, effort: "low" });
  assert.deepEqual(setupOf(low), { cliModel, effort: "low" });
  assert.equal(agentUsed(low).effort, "low");
  assert.deepEqual(choiceOf(low), { ...OWN, cliModel, effort: "low" });
  assert.deepEqual(setupOf(runAgent(data, cli, { ...OWN, cliModel })), { cliModel });

  const model = "openai/sample";
  const direct = { ...SETTINGS, openCode: { source: "direct", model, effort: "high" } } as const;
  const openCode = { source: "direct", model } as const;
  const atHigh = runAgent(data, direct, undefined);
  assert.deepEqual(setupOf(atHigh), { openCode, effort: "high" });
  assert.deepEqual(choiceOf(atHigh), { ...OWN, openCodeModel: model, effort: "high" });
  const plain = runAgent(data, direct, { ...OWN, openCodeModel: model });
  assert.deepEqual(setupOf(plain), { openCode });
});

void test("a provider with its own tool runs from Settings or a pick, and says who it was", async () => {
  const current = { ...SETTINGS, cliModel: "claude/opus" };
  const agent = runAgent(data, current, undefined);
  assert.deepEqual(setupOf(agent), { cliModel: "claude/opus" });
  const { cli, account, model } = agentUsed(agent);
  assert.deepEqual({ cli, account, model }, { cli: "claude", account: null, model: "claude/opus" });
  // A page that still showed Codex, or another model, did not agree to send the search here.
  assert.equal(acceptsConfirmation(agent, { searchModel: null }), false);
  assert.equal(acceptsConfirmation(agent, { searchModel: "claude/sonnet" }), false);
  assert.equal(acceptsConfirmation(agent, { searchModel: "claude/opus" }), true);
  const picked = runAgent(data, current, { ...OWN, cliModel: "grok/grok-two" });
  assert.equal(agentUsed(picked).cli, "grok");
  assert.deepEqual(runAgent(data, current, OWN), runAgent(data, SETTINGS, OWN));
});
