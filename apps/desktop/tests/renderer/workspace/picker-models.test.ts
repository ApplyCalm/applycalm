import assert from "node:assert/strict";
import { test } from "node:test";
import type { Agent } from "../../../src/shared/job.ts";
import {
  combinedStatus,
  changeFor,
  type Item,
  type ItemGroup,
  keepFavorites,
  preferred,
  selected,
} from "../../../src/renderer/workspace/picker-models.ts";
import { pendingPicks } from "../../../src/renderer/workspace/pending-picks.ts";

void test("numbered shortcuts wait for both providers even after one catalog fails", () => {
  assert.equal(combinedStatus("failed", "loading"), "loading");
  assert.equal(combinedStatus("loading", "failed"), "loading");
  assert.equal(combinedStatus(undefined, "failed"), "failed");
});

const agent: Agent = { account: null, model: "sol", effort: null, serviceTier: null };
const model: Item = {
  kind: "model",
  source: { id: "codex", name: "Codex", kind: "model" },
  value: "sol",
  key: "codex:sol",
  label: "Sol",
};

void test("choosing the displayed model leaves the application following Settings", () => {
  assert.equal(changeFor(agent, model), undefined);
  assert.deepEqual(changeFor(agent, model, { ...agent, account: "work" }), {
    account: null,
    model: "sol",
  });
});

void test("a setting that names no agent yet takes the agent its picker starts from", () => {
  assert.deepEqual(changeFor(agent, model, undefined, true), { account: null, model: "sol" });
  assert.equal(changeFor(agent, model, agent, true), undefined);
});

void test("Codex's own model is the one in use while the person picked no other", () => {
  const own: Agent = { ...agent, model: null };
  const row: Item = { ...model, own: true };
  assert.equal(selected(own, row), true);
  assert.equal(selected(own, model), false);
  // Pressed again, it still follows Codex, and does not fix the model of today.
  assert.equal(changeFor(own, row), undefined);
  assert.equal(selected({ ...own, cli: "claude", model: "claude/opus" }, row), false);
  assert.equal(selected({ ...own, model: "luna" }, row), false);
});

void test("the row of Codex's own model follows Codex, whatever was picked before", () => {
  const row: Item = { ...model, own: true };
  const follows = { account: null, model: null };
  assert.deepEqual(changeFor({ ...agent, model: "luna" }, row), follows);
  assert.deepEqual(changeFor({ ...agent, cli: "claude", model: "claude/opus" }, row), follows);
  // Also where the same model was saved by its name, as earlier versions did.
  assert.deepEqual(changeFor(agent, row), follows);
  // As a first fallback, or where new applications start with another agent.
  assert.deepEqual(changeFor({ ...agent, model: null }, row, undefined, true), follows);
});

void test("Codex's own model picked right after its account is saved too", async () => {
  const claude: Agent = { ...agent, cli: "claude", model: "claude/opus" };
  const pending = pendingPicks();
  const change = changeFor(claude, onAccount("codex"));
  assert.deepEqual(change, { account: null });
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const saving = pending.save(change ?? {}, () => promise);
  // The app gives the account the model Codex had there before, which the picker does not know yet.
  const row: Item = { ...model, own: true };
  assert.deepEqual(changeFor(claude, row, pending.latest()), { account: null, model: null });
  assert.equal(changeFor(claude, onAccount("codex"), pending.latest()), undefined);
  resolve(true);
  await saving;
});

const onAccount = (id: string): Item => ({
  ...model,
  kind: "account",
  source: { id, name: id, kind: "model" },
  value: "",
});

void test("the default account picked as the first fallback is named whole, so another pick can follow", async () => {
  const work: Agent = { ...agent, account: "codex-1a2b3c4d" };
  const first = changeFor(work, onAccount("codex-1a2b3c4d"), undefined, true);
  assert.deepEqual(first, { account: "codex-1a2b3c4d", model: "sol" });
  const pending = pendingPicks();
  const kept = Promise.withResolvers<boolean>();
  const saving = pending.save(first ?? {}, () => kept.promise);
  // The first pick is not saved yet as the person picks their own Codex.
  assert.deepEqual(changeFor(work, onAccount("codex"), pending.latest(), true), {
    account: null,
    model: null,
  });
  kept.resolve(true);
  await saving;
});

void test("Codex's account picked from another provider names no model, and is done once shown", async () => {
  const claude: Agent = { ...agent, cli: "claude", model: "claude/opus" };
  const change = changeFor(claude, onAccount("codex"));
  assert.deepEqual(change, { account: null });
  const pending = pendingPicks();
  await pending.save(change ?? {}, async () => true);
  assert.notEqual(pending.latest(), undefined);
  // Codex comes back with the model it had.
  pending.shown(agent);
  assert.equal(pending.latest(), undefined);
});

void test("the current direct model needs no save, even if Settings no longer offers it", () => {
  for (const kind of ["pi", "openCode"] as const) {
    const direct = { ...model, kind, source: { id: kind, name: kind, kind } };
    assert.equal(changeFor({ ...agent, [kind]: true }, direct), undefined);
    assert.deepEqual(changeFor(agent, direct), { [kind]: true, model: "sol" });
  }
});

void test("the current account is read first and the browsed account leads matching models", () => {
  const accounts = [{ id: "codex" }, { id: "work" }, { id: "side" }];
  assert.deepEqual(
    preferred(accounts, "work").map((a) => a.id),
    ["work", "codex", "side"],
  );
  assert.deepEqual(
    preferred(accounts, "work", "side").map((a) => a.id),
    ["side", "work", "codex"],
  );
  assert.deepEqual(
    preferred(accounts, "work", "all").map((a) => a.id),
    ["work", "codex", "side"],
  );
});

void test("a model of a provider's own tool is picked by its provider, and needs no save when current", () => {
  const source = { id: "claude", name: "Claude Code", kind: "cli" } as const;
  const item: Item = { ...model, kind: "cli", source, value: "claude/opus" };
  assert.deepEqual(changeFor(agent, item), { cli: "claude", model: "claude/opus" });
  assert.equal(changeFor({ ...agent, cli: "claude", model: "claude/opus" }, item), undefined);
});

const nothing = () => ({ status: undefined, models: undefined, saved: [], signIn: false });
const catalogs = { piOf: nothing, openCodeOf: nothing };

void test("a favorite of Codex stays saved while Codex is off the menu, and one of a removed account goes", () => {
  const group: ItemGroup = { id: "codex", label: "Codex", items: [model] };
  const [own, gone, work, side] = [
    { source: "codex", model: "sol" },
    { source: "codex", model: "luna" },
    { source: "codex-1a2b3c4d", model: "sol" },
    { source: "codex-9f8e7d6c", model: "sol" },
  ];
  const all = [own, gone, work, side];
  assert.deepEqual(keepFavorites(all, [group], catalogs, []), [own]);
  assert.deepEqual(keepFavorites(all, [], catalogs, ["codex", "codex-1a2b3c4d"]), [
    own,
    gone,
    work,
  ]);
});

const WORK = "claude-00000000-0000-4000-8000-000000000001";
const HOME = "opencode-00000000-0000-4000-8000-000000000002";

const itemOf = (id: string, kind: Item["source"]["kind"], value: string): Item => ({
  ...model,
  kind,
  source: { id, name: id, kind },
  value,
});

void test("a model of an added setup is picked with the setup, and the provider's own without one", () => {
  const opus = itemOf(WORK, "cli", "claude/opus");
  assert.deepEqual(changeFor(agent, opus), { cli: "claude", account: WORK, model: "claude/opus" });
  const onWork: Agent = { ...agent, account: WORK, cli: "claude", model: "claude/opus" };
  assert.equal(changeFor(onWork, opus), undefined);
  assert.deepEqual(changeFor(onWork, itemOf("claude", "cli", "claude/opus")), {
    cli: "claude",
    model: "claude/opus",
  });
  assert.deepEqual(changeFor(agent, itemOf(HOME, "openCode", "openai/sample")), {
    openCode: true,
    account: HOME,
    model: "openai/sample",
  });
});

void test("Codex picked from an added setup of another provider starts on the account of the row", () => {
  const onWork: Agent = { ...agent, account: WORK, cli: "claude", model: "claude/opus" };
  // It names no model, so Codex comes back with the one it had (job-agent.ts).
  assert.deepEqual(changeFor(onWork, onAccount("codex")), { account: null });
});

void test("a favorite of an added setup stays while its provider is off the menu, and goes with it", () => {
  const [own, work] = [
    { source: "claude", model: "claude/opus" },
    { source: WORK, model: "claude/opus" },
  ] as const;
  assert.deepEqual(keepFavorites([own, work], [], catalogs, [WORK]), [own, work]);
  assert.deepEqual(keepFavorites([own, work], [], catalogs, []), [own]);
});
