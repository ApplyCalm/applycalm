import assert from "node:assert/strict";
import { test } from "node:test";
import type { Agent } from "../../../src/shared/job.ts";
import {
  combinedStatus,
  changeFor,
  type Item,
  preferred,
} from "../../../src/renderer/workspace/picker-models.ts";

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
