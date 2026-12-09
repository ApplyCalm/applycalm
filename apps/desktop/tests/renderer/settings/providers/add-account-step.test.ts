// The add-account dialog, as T3 Code's: it asks for a name, then shows the added account's sign-in,
// and closes by itself once that account is signed in.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addStep,
  CLOSED,
  opened,
  shut,
} from "../../../../src/renderer/settings/providers/add-account-step.ts";
import {
  CODEX,
  CODEX_MISSING,
  CODEX_SIGNED_OUT,
} from "../../../../src/renderer/preview/data/providers.ts";

const ID = "codex-made-up";

void test("a closed dialog has no step, and an opened one asks for the name", () => {
  assert.equal(addStep(CLOSED, undefined), "closed");
  assert.equal(addStep(opened(CLOSED), CODEX), "name");
});

void test("each opening starts a new form, with no account added", () => {
  const first = { ...opened(CLOSED), added: ID };
  const second = opened(first);
  assert.equal(second.added, undefined);
  assert.notEqual(second.round, first.round);
  // A shut dialog keeps its round, so the dialog that closes is not made anew as it closes.
  assert.equal(shut(first).round, first.round);
  assert.equal(addStep(shut(first), CODEX), "closed");
});

void test("the added account's sign-in shows until its check says it is signed in", () => {
  const added = { ...opened(CLOSED), added: ID };
  for (const view of [undefined, "loading", "failed", CODEX_SIGNED_OUT, CODEX_MISSING] as const) {
    assert.equal(addStep(added, view), "setup");
  }
  assert.equal(addStep({ ...added, open: false }, CODEX), "closed");
  assert.equal(addStep(added, CODEX), "done");
});
