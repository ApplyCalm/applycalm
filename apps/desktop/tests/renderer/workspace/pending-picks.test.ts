import assert from "node:assert/strict";
import { test } from "node:test";
import { pendingPicks } from "../../../src/renderer/workspace/pending-picks.ts";
import { changeFor, type Item } from "../../../src/renderer/workspace/picker-models.ts";

const codex = { account: null, model: "sol", effort: null, serviceTier: null };
const direct = { openCode: true, model: "openai/sample" } as const;
const choice: Item = {
  kind: "openCode",
  source: { id: "openCode", name: "OpenCode", kind: "openCode" },
  value: direct.model,
  key: "openCode:openai/sample",
  label: "Sample",
};

void test("a rejected pick still lets the person undo a switch before the job refreshes", async () => {
  const pending = pendingPicks();
  await pending.save(codex, () => Promise.resolve(true));
  await pending.save({ openCode: true, model: "mistral/example" }, () => Promise.resolve(false));
  assert.deepEqual(changeFor({ ...codex, ...direct }, choice, pending.latest()), direct);
  pending.shown(codex);
  assert.equal(pending.latest(), undefined);
});

void test("replies arriving out of order never bring back a rejected pick", async () => {
  const pending = pendingPicks();
  const first = Promise.withResolvers<boolean>();
  const last = Promise.withResolvers<boolean>();
  const a = pending.save(codex, () => first.promise);
  const b = pending.save(direct, () => last.promise);
  first.resolve(false);
  await a;
  assert.equal(pending.latest()?.model, direct.model);
  last.resolve(false);
  await b;
  assert.equal(pending.latest(), undefined);
});

void test("a refresh showing the old model cannot confirm a rejected switch back", async () => {
  const pending = pendingPicks();
  await pending.save(codex, () => Promise.resolve(true));
  const reply = Promise.withResolvers<boolean>();
  const saving = pending.save(direct, () => reply.promise);
  pending.shown({ ...codex, ...direct });
  reply.resolve(false);
  await saving;
  assert.deepEqual(pending.latest(), codex);
});
