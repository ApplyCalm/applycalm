// Whose fields name the models new applications start with, which decides a model's removal.
import assert from "node:assert/strict";
import { test } from "node:test";
import { modelsInUse } from "../../../../src/renderer/settings/providers/codex-page.ts";

const FOLLOWS = { id: "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d", name: "Work" };
const OWN = { id: "codex-6e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d", name: "Home", tool: {} };
const list = [FOLLOWS, OWN];

void test("Codex's own models are in use while the account in use has no fields of its own", () => {
  assert.equal(modelsInUse({ list, inUse: null }, "codex"), true);
  assert.equal(modelsInUse({ list, inUse: FOLLOWS.id }, "codex"), true);
  assert.equal(modelsInUse({ list, inUse: OWN.id }, "codex"), false);
});

void test("an account's models are in use while new applications start with it alone", () => {
  assert.equal(modelsInUse({ list, inUse: FOLLOWS.id }, FOLLOWS.id), true);
  assert.equal(modelsInUse({ list, inUse: OWN.id }, OWN.id), true);
  assert.equal(modelsInUse({ list, inUse: null }, OWN.id), false);
  assert.equal(modelsInUse({ list, inUse: OWN.id }, FOLLOWS.id), false);
});
