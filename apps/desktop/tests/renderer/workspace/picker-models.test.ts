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

void test("a favorite of Codex stays saved while Codex is off the menu, and one of a removed account goes", () => {
  const catalogs = { pi: [], openCode: [] };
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
